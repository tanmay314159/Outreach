"use client"

import { Suspense, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Pencil, Plus, Star } from "lucide-react"
import { API_URL } from "@/lib/api"
import { AppShell, useRequireAuth } from "@/components/app/AppShell"
import { LeadDetail } from "@/components/app/LeadDetail"
import { SearchReport } from "@/components/app/SearchReport"
import { domainOf, scoreTone, type Company } from "@/components/app/leads"
import { DETAIL_LABELS, cleanDetails, formatDuration, savePrefill, searchInfoFrom, type SearchDetails, type SearchInfo } from "@/lib/search"

/** Wide screens show the list and the open lead side by side; narrower ones show one at a time. */
function useWide() {
  const [wide, setWide] = useState(true)
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1100px)")
    const update = () => setWide(mq.matches)
    update()
    mq.addEventListener("change", update)
    return () => mq.removeEventListener("change", update)
  }, [])
  return wide
}

function LeadRow({ company, selected, onSelect }: { company: Company; selected: boolean; onSelect: () => void }) {
  const r = company.perSourceResult
  const score = Math.round(r.fit_score)
  const tone = scoreTone(score)
  // The rating already sits next to the website, so leave it out of the reasons here.
  const reasons = (r.score_reasons ?? []).filter((x) => !x.startsWith("★"))
  const where = r.website || !r.maps_url ? domainOf(r.website || company.url) : "Google Maps listing, no website"

  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className={`group relative grid w-full grid-cols-[56px_minmax(0,1fr)] gap-4 px-5 py-5 text-left transition-colors sm:px-8 ${
          selected ? "bg-white" : "hover:bg-white/60"
        }`}
      >
        {selected && <span className="absolute inset-y-0 left-0 w-[3px] bg-signal" />}
        <div>
          <p className="font-display text-[34px] font-medium leading-none tracking-[-0.05em] tabular-nums">{score}</p>
          <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-[#141413]/10" title={`${tone.label}: ${score} out of 100`}>
            <div className={`h-full ${tone.bar}`} style={{ width: `${score}%` }} />
          </div>
          <span className="sr-only">{tone.label}, score {score} out of 100</span>
        </div>
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-medium tracking-tight">{r.company_name || domainOf(company.url)}</p>
          <p className="mt-0.5 flex items-center gap-2 truncate text-sm text-[#141413]/55">
            <span className="truncate">{where}</span>
            {r.rating ? (
              <span className="inline-flex shrink-0 items-center gap-1">
                <Star className="h-3 w-3 fill-signal text-signal" />
                {r.rating}
              </span>
            ) : null}
          </p>
          {reasons.length > 0 && <p className="mt-2 truncate text-sm text-[#141413]/75">{reasons.join(", ")}</p>}
          {r.summary && <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-[#141413]/55">{r.summary}</p>}
        </div>
      </button>
    </li>
  )
}

function ResultsContent() {
  const router = useRouter()
  const params = useSearchParams()
  const queryId = params.get("queryId")
  const ready = useRequireAuth()
  const wide = useWide()
  const [companies, setCompanies] = useState<Company[]>([])
  const [info, setInfo] = useState<SearchInfo | null>(null)
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading")
  const [selected, setSelected] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<Map<number, "positive" | "negative">>(new Map())

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    const load = async () => {
      setStatus("loading")
      setSelected(null)
      let data: any = null
      if (queryId) {
        try {
          const response = await fetch(`${API_URL}/query/${queryId}/responses`, {
            headers: { Authorization: `Bearer ${localStorage.getItem("access_token")}` },
          })
          if (response.status === 401) return router.replace("/auth/login")
          if (response.ok) data = await response.json()
        } catch {}
      } else {
        try {
          data = JSON.parse(localStorage.getItem("extractionResults") || "null")
        } catch {}
      }
      if (cancelled) return
      if (!data) {
        setStatus("error")
        return
      }
      const list: Company[] = Object.entries(data.contacts_found || {}).map(([url, result]: [string, any]) => ({ url, perSourceResult: result }))
      list.sort((a, b) => b.perSourceResult.fit_score - a.perSourceResult.fit_score)
      setCompanies(list)
      setInfo(searchInfoFrom(data, queryId))
      setStatus("ready")
    }
    load()
    return () => {
      cancelled = true
    }
  }, [ready, queryId, router])

  // On wide screens open the best lead straight away, so the right side is never empty.
  useEffect(() => {
    if (wide && status === "ready" && !selected && companies.length) setSelected(companies[0].url)
  }, [wide, status, selected, companies])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && selected && !wide) setSelected(null)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [selected, wide])

  const sendFeedback = async (responseId: number | undefined, value: "positive" | "negative") => {
    if (!responseId) return
    const previous = feedback.get(responseId)
    setFeedback((m) => new Map(m).set(responseId, value))
    try {
      const response = await fetch(`${API_URL}/feedback/${responseId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("access_token")}` },
        body: JSON.stringify({ feedback: value }),
      })
      if (!response.ok) throw new Error()
    } catch {
      setFeedback((m) => {
        const next = new Map(m)
        if (previous) next.set(responseId, previous)
        else next.delete(responseId)
        return next
      })
    }
  }

  const editSearch = () => {
    if (info) savePrefill(info.query, info.details)
    router.push("/search")
  }

  if (!ready) return null

  const current = companies.find((c) => c.url === selected) || null
  const filled = info ? (Object.entries(cleanDetails(info.details)) as [keyof SearchDetails, string][]) : []
  const stats = info?.stats

  const list = (
    <div className="h-full overflow-y-auto">
      <header className="px-5 pb-6 pt-10 sm:px-8 sm:pt-12">
        {status === "loading" ? (
          <div aria-hidden="true">
            <div className="h-3 w-24 animate-pulse rounded bg-[#141413]/[0.07]" />
            <div className="mt-4 h-8 w-4/5 animate-pulse rounded bg-[#141413]/[0.07]" />
          </div>
        ) : (
          <>
            <p className="text-sm text-[#141413]/55">
              {companies.length} {companies.length === 1 ? "lead" : "leads"} for
            </p>
            <h1 className="mt-1.5 font-display text-[clamp(1.6rem,3vw,2.25rem)] font-medium leading-[1.1] tracking-[-0.03em] text-pretty">
              {info?.query ? <>&ldquo;{info.query}&rdquo;</> : "Your search"}
            </h1>
            {filled.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {filled.map(([k, v]) => (
                  <li key={k} className="max-w-full truncate rounded-full bg-[#141413]/[0.06] px-2.5 py-1 text-xs text-[#141413]/75" title={`${DETAIL_LABELS[k]}: ${v}`}>
                    {DETAIL_LABELS[k]}: {v}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              <button
                type="button"
                onClick={editSearch}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#141413]/15 px-3 text-sm font-medium hover:border-[#141413]/40"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit search
              </button>
              {stats && (
                <p className="text-sm text-[#141413]/55">
                  {formatDuration(stats.total_seconds)}
                  {info?.cached ? " (earlier run)" : ""}, {stats.pages_crawled} pages read, {stats.contacts_found}{" "}
                  {stats.contacts_found === 1 ? "contact" : "contacts"} found
                </p>
              )}
            </div>
            {info && (
              <div className="mt-4">
                <SearchReport info={info} />
              </div>
            )}
          </>
        )}
      </header>

      {status === "loading" ? (
        <ul aria-label="Loading leads" className="border-t border-[#141413]/10">
          {[0, 1, 2].map((i) => (
            <li key={i} className="grid grid-cols-[56px_minmax(0,1fr)] gap-4 border-b border-[#141413]/10 px-5 py-5 sm:px-8">
              <div className="h-8 w-10 animate-pulse rounded bg-[#141413]/[0.07]" />
              <div className="space-y-2">
                <div className="h-4 w-2/3 animate-pulse rounded bg-[#141413]/[0.07]" />
                <div className="h-3 w-1/3 animate-pulse rounded bg-[#141413]/[0.07]" />
                <div className="h-3 w-5/6 animate-pulse rounded bg-[#141413]/[0.07]" />
              </div>
            </li>
          ))}
        </ul>
      ) : status === "error" ? (
        <div className="border-t border-[#141413]/10 px-5 py-12 sm:px-8">
          <p className="font-medium">This search can&apos;t be opened.</p>
          <p className="mt-1.5 max-w-md text-sm text-[#141413]/60">
            It may have been removed, or the server can&apos;t be reached. Start a new search, or pick another one from your past searches.
          </p>
          <button
            type="button"
            onClick={() => router.push("/search")}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#141413] px-4 text-sm font-medium text-[#F3F1EC] hover:bg-[#2a2a28]"
          >
            <Plus className="h-4 w-4" />
            New search
          </button>
        </div>
      ) : companies.length === 0 ? (
        <div className="border-t border-[#141413]/10 px-5 py-12 sm:px-8">
          <p className="font-medium">No companies matched this search.</p>
          <p className="mt-1.5 max-w-md text-sm text-[#141413]/60">
            Try a wider area, a more common name for what they do, or drop a requirement. &ldquo;How we searched&rdquo; above shows what was left out and why.
          </p>
          <button
            type="button"
            onClick={editSearch}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#141413] px-4 text-sm font-medium text-[#F3F1EC] hover:bg-[#2a2a28]"
          >
            <Pencil className="h-4 w-4" />
            Edit search
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-[#141413]/10 border-y border-[#141413]/10">
          {companies.map((c) => (
            <LeadRow key={c.url} company={c} selected={c.url === selected} onSelect={() => setSelected(c.url)} />
          ))}
        </ul>
      )}
    </div>
  )

  const detail = current && (
    <LeadDetail
      company={current}
      queryId={info?.queryId ?? null}
      feedback={current.perSourceResult.response_id ? feedback.get(current.perSourceResult.response_id) : undefined}
      onFeedback={(v) => sendFeedback(current.perSourceResult.response_id, v)}
      onClose={() => setSelected(null)}
      overlay={!wide}
    />
  )

  return (
    <AppShell>
      {wide ? (
        <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="min-h-0 border-r border-[#141413]/10">{list}</div>
          <div className="min-h-0">
            {detail || (
              <div className="grid h-full place-items-center px-8 text-center text-sm text-[#141413]/50">
                {status === "ready" && companies.length > 0 ? "Pick a lead to see its contacts and score." : null}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="relative h-full">
          {list}
          {detail && <div className="fixed inset-0 z-40">{detail}</div>}
        </div>
      )}
    </AppShell>
  )
}

export default function ResultsPage() {
  return (
    <Suspense fallback={null}>
      <ResultsContent />
    </Suspense>
  )
}
