"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Check, Pencil, RotateCw } from "lucide-react"
import { API_URL } from "@/lib/api"
import { AppShell, useRequireAuth } from "@/components/app/AppShell"
import { DETAIL_LABELS, cleanDetails, formatDuration, loadPendingSearch, savePrefill, type SearchDetails } from "@/lib/search"

// The backend's steps in order, with a rough typical duration in seconds. The server doesn't
// report progress while it works, so the current step is an estimate; the results page shows real timings.
const STEPS = [
  { name: "Understand your request", typical: 2 },
  { name: "Search Google Maps and the web", typical: 3 },
  { name: "Pick matching companies", typical: 4 },
  { name: "Read company websites", typical: 25 },
  { name: "Find contacts", typical: 4 },
  { name: "Score the leads", typical: 1 },
]

export default function ProcessPage() {
  const router = useRouter()
  const ready = useRequireAuth()
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [details, setDetails] = useState<SearchDetails>({})
  const [startedAt, setStartedAt] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())
  const started = useRef(false)

  const run = useCallback(
    async (q: string, d: SearchDetails) => {
      const token = localStorage.getItem("access_token")
      setError(null)
      setStartedAt(Date.now())
      try {
        const response = await fetch(`${API_URL}/extract`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ query: q, details: d }),
        })
        const data = await response.json().catch(() => ({}))
        if (response.status === 401) {
          router.replace("/auth/login")
          return
        }
        if (!response.ok) {
          setError(data.detail || `The server stopped the search (error ${response.status}).`)
          return
        }
        localStorage.setItem("extractionResults", JSON.stringify(data))
        router.replace(data.query_id ? `/results?queryId=${data.query_id}` : "/results")
      } catch {
        setError("The server can't be reached. Check that the backend is running, then try again.")
      }
    },
    [router],
  )

  useEffect(() => {
    // Guard against running the (slow, paid) search twice.
    if (!ready || started.current) return
    started.current = true
    const pending = loadPendingSearch()
    if (!pending.query) {
      router.replace("/search")
      return
    }
    setQuery(pending.query)
    setDetails(pending.details)
    run(pending.query, pending.details)
  }, [ready, router, run])

  useEffect(() => {
    if (error) return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [error])

  const editSearch = () => {
    savePrefill(query, details)
    router.push("/search")
  }

  if (!ready) return null

  const elapsed = Math.max(0, (now - startedAt) / 1000)
  let current = STEPS.length - 1
  let acc = 0
  for (let i = 0; i < STEPS.length; i++) {
    acc += STEPS[i].typical
    if (elapsed < acc) {
      current = i
      break
    }
  }
  const filled = Object.entries(cleanDetails(details)) as [keyof SearchDetails, string][]

  return (
    <AppShell>
      <div className="h-full overflow-y-auto">
        <div className="mx-auto w-full max-w-[880px] px-5 pb-20 pt-12 sm:px-10 sm:pt-20">
          <p className="text-sm text-[#141413]/55">{error ? "Search stopped" : "Finding leads for"}</p>
          <h1 className="mt-2 font-display text-[clamp(1.75rem,4vw,2.75rem)] font-medium leading-[1.08] tracking-[-0.035em] text-pretty">
            {query ? <>&ldquo;{query}&rdquo;</> : " "}
          </h1>
          {filled.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-1.5">
              {filled.map(([k, v]) => (
                <li key={k} className="max-w-full truncate rounded-full bg-[#141413]/[0.06] px-2.5 py-1 text-xs text-[#141413]/75" title={`${DETAIL_LABELS[k]}: ${v}`}>
                  {DETAIL_LABELS[k]}: {v}
                </li>
              ))}
            </ul>
          )}

          {error ? (
            <div role="alert" className="mt-10 max-w-xl rounded-2xl border border-[#141413]/10 bg-white p-6">
              <p className="font-medium">The search didn&apos;t finish.</p>
              <p className="mt-1.5 break-words text-sm leading-relaxed text-[#141413]/65">{error}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => run(query, details)}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#141413] px-4 text-sm font-medium text-[#F3F1EC] hover:bg-[#2a2a28]"
                >
                  <RotateCw className="h-4 w-4" />
                  Try again
                </button>
                <button
                  type="button"
                  onClick={editSearch}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#141413]/15 px-4 text-sm font-medium hover:border-[#141413]/40"
                >
                  <Pencil className="h-4 w-4" />
                  Edit search
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-12 grid gap-10 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-16">
              <div>
                <p className="font-display text-[clamp(3rem,7vw,5rem)] font-medium leading-none tracking-[-0.05em] tabular-nums" aria-live="off">
                  {formatDuration(elapsed)}
                </p>
                <p className="mt-2 text-sm text-[#141413]/55">Usually under a minute</p>
              </div>

              <ol className="relative" aria-label="Search progress">
                {STEPS.map((step, i) => {
                  const state = i < current ? "done" : i === current ? "now" : "next"
                  return (
                    <li key={step.name} className="relative flex gap-4 pb-6 last:pb-0" aria-current={state === "now" ? "step" : undefined}>
                      {i < STEPS.length - 1 && (
                        <span className={`absolute left-[11px] top-7 h-[calc(100%-28px)] w-px ${i < current ? "bg-[#141413]" : "bg-[#141413]/15"}`} />
                      )}
                      <span
                        className={`relative z-10 mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                          state === "done"
                            ? "bg-[#141413] text-[#F3F1EC]"
                            : state === "now"
                              ? "app-step-pulse bg-signal"
                              : "border border-[#141413]/20 bg-[#F3F1EC]"
                        }`}
                      >
                        {state === "done" && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                        {state === "now" && <span className="h-2 w-2 rounded-full bg-[#141413]" />}
                      </span>
                      <span className={`pt-0.5 text-[15px] ${state === "next" ? "text-[#141413]/45" : state === "now" ? "font-medium" : "text-[#141413]/70"}`}>
                        {step.name}
                        {state === "now" && <span className="sr-only"> (in progress)</span>}
                      </span>
                    </li>
                  )
                })}
              </ol>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  )
}
