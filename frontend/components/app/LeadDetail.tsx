"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowLeft, ArrowUpRight, Check, Copy, Mail, MapPin, Phone, Star, ThumbsDown, ThumbsUp } from "lucide-react"
import { API_URL } from "@/lib/api"
import { domainOf, scoreTone, type Company } from "@/components/app/leads"

const BREAKDOWN: Record<string, { label: string; max: number }> = {
  match: { label: "Matches your request", max: 45 },
  location: { label: "Location", max: 25 },
  reachable: { label: "Can be reached", max: 20 },
  search: { label: "Google presence", max: 10 },
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        } catch {}
      }}
      title={done ? "Copied" : `Copy ${label}`}
      aria-label={done ? "Copied" : `Copy ${label}`}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[#141413]/45 transition-colors hover:bg-[#141413]/[0.06] hover:text-[#141413]"
    >
      {done ? <Check className="h-3.5 w-3.5 text-[#141413]" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-[#141413]/10 py-6">
      <h3 className="mb-4 text-sm font-medium text-[#141413]/55">{title}</h3>
      {children}
    </section>
  )
}

type Props = {
  company: Company
  queryId: number | null
  feedback: "positive" | "negative" | undefined
  onFeedback: (value: "positive" | "negative") => void
  onClose: () => void
  /** Small screens: the panel covers the list and closes with a back button. */
  overlay: boolean
}

export function LeadDetail({ company, queryId, feedback, onFeedback, onClose, overlay }: Props) {
  const r = company.perSourceResult
  const [emailState, setEmailState] = useState<{ status: "idle" | "busy" | "error"; message?: string }>({ status: "idle" })
  const scroller = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const emails = r.contacts.map((c) => c.email).filter(Boolean) as string[]
  const score = Math.round(r.fit_score)
  const tone = scoreTone(score)
  const website = r.website || (!r.maps_url ? company.url : null)

  useEffect(() => {
    setEmailState({ status: "idle" })
    scroller.current?.scrollTo({ top: 0 })
    if (overlay) heading.current?.focus()
  }, [company.url, overlay])

  const writeEmail = async () => {
    if (!queryId) {
      setEmailState({ status: "error", message: "This search wasn't saved, so no email can be written. Open it from your past searches and try again." })
      return
    }
    const recipient = r.contacts.find((c) => c.email)
    setEmailState({ status: "busy" })
    try {
      const response = await fetch(`${API_URL}/generate_email`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("access_token")}` },
        body: JSON.stringify({
          query_id: queryId,
          summary: r.summary,
          company_url: company.url,
          contact_name: recipient?.name || null,
          contact_designation: recipient?.designation || null,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setEmailState({ status: "error", message: data.detail || `The email couldn't be written (error ${response.status}). Try again.` })
        return
      }
      const url = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(emails.join(","))}&su=${encodeURIComponent(data.subject)}&body=${encodeURIComponent(data.body)}`
      window.open(url, "_blank", "noopener")
      setEmailState({ status: "idle" })
    } catch {
      setEmailState({ status: "error", message: "The server can't be reached. Check that the backend is running, then try again." })
    }
  }

  return (
    <div className={`flex h-full min-h-0 flex-col bg-white ${overlay ? "app-panel-in" : ""}`}>
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#141413]/10 px-3 sm:px-5">
        {overlay ? (
          <button type="button" onClick={onClose} className="-ml-1 inline-flex h-10 items-center gap-2 rounded-lg px-2 text-sm font-medium hover:bg-[#141413]/[0.05]">
            <ArrowLeft className="h-4 w-4" />
            All leads
          </button>
        ) : (
          <span className="text-sm text-[#141413]/55">Lead details</span>
        )}
        <div className="flex items-center gap-1">
          <span className="mr-1 hidden text-sm text-[#141413]/55 sm:inline">Good lead?</span>
          {(["positive", "negative"] as const).map((v) => {
            const Icon = v === "positive" ? ThumbsUp : ThumbsDown
            const on = feedback === v
            return (
              <button
                key={v}
                type="button"
                onClick={() => onFeedback(v)}
                aria-pressed={on}
                title={v === "positive" ? "Good lead" : "Poor lead"}
                aria-label={v === "positive" ? "Good lead" : "Poor lead"}
                className={`grid h-9 w-9 place-items-center rounded-lg transition-colors ${
                  on ? "bg-[#141413] text-[#F3F1EC]" : "text-[#141413]/55 hover:bg-[#141413]/[0.06] hover:text-[#141413]"
                }`}
              >
                <Icon className="h-4 w-4" />
              </button>
            )
          })}
        </div>
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="px-5 pt-7 sm:px-8">
          <h2 ref={heading} tabIndex={-1} className="font-display text-[clamp(1.6rem,3vw,2.25rem)] font-medium leading-[1.08] tracking-[-0.03em] focus:outline-none">
            {r.company_name || domainOf(company.url)}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#141413]/60">
            {r.company_type && <span>{r.company_type}</span>}
            {r.rating ? (
              <span className="inline-flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-signal text-signal" />
                {r.rating}
                {r.rating_count ? <span className="text-[#141413]/45">({r.rating_count} reviews)</span> : null}
              </span>
            ) : null}
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {website && (
              <a href={website} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#141413]/15 px-3 text-sm hover:border-[#141413]/40">
                {domainOf(website)}
                <ArrowUpRight className="h-3.5 w-3.5 text-[#141413]/50" />
              </a>
            )}
            {r.maps_url && (
              <a href={r.maps_url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#141413]/15 px-3 text-sm hover:border-[#141413]/40">
                Google Maps
                <ArrowUpRight className="h-3.5 w-3.5 text-[#141413]/50" />
              </a>
            )}
          </div>

          {r.address && (
            <p className="mt-5 flex gap-2 text-sm text-[#141413]/70">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#141413]/40" />
              {r.address}
            </p>
          )}
          {r.summary && <p className="mt-5 max-w-[62ch] pb-6 text-[15px] leading-relaxed text-[#141413]/80">{r.summary}</p>}
        </div>

        <div className="px-5 sm:px-8">
          <Section title="Lead score">
            <div className="flex items-end gap-3">
              <p className="font-display text-6xl font-medium leading-none tracking-[-0.05em] tabular-nums">{score}</p>
              <p className="pb-1 text-sm text-[#141413]/50">out of 100</p>
            </div>
            <div className="mt-3 h-1 w-full max-w-sm overflow-hidden rounded-full bg-[#141413]/10">
              <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${score}%` }} />
            </div>
            {r.score_breakdown && Object.keys(r.score_breakdown).length > 0 && (
              <dl className="mt-6 grid max-w-md gap-3 text-sm">
                {Object.entries(r.score_breakdown).map(([key, points]) => {
                  const meta = BREAKDOWN[key] ?? { label: key, max: 100 }
                  return (
                    <div key={key} className="grid grid-cols-[minmax(0,1fr)_88px_44px] items-center gap-3">
                      <dt className="text-[#141413]/70">{meta.label}</dt>
                      <dd className="h-1.5 overflow-hidden rounded-full bg-[#141413]/10">
                        <div className="h-full rounded-full bg-[#141413]" style={{ width: `${Math.min(100, (points / meta.max) * 100)}%` }} />
                      </dd>
                      <dd className="text-right tabular-nums text-[#141413]/60">
                        {points.toFixed(0)}/{meta.max}
                      </dd>
                    </div>
                  )
                })}
              </dl>
            )}
            {!!r.score_reasons?.length && (
              <ul className="mt-5 flex flex-wrap gap-1.5">
                {r.score_reasons.map((reason) => (
                  <li key={reason} className="rounded-full bg-[#141413]/[0.06] px-2.5 py-1 text-xs text-[#141413]/75">
                    {reason}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title={r.contacts.length ? `Contacts (${r.contacts.length})` : "Contacts"}>
            {r.contacts.length === 0 ? (
              <p className="text-sm text-[#141413]/60">No contacts were found on their website. Use the links above to reach them.</p>
            ) : (
              <ul className="divide-y divide-[#141413]/10 rounded-xl border border-[#141413]/10">
                {r.contacts.map((c, i) => (
                  <li key={i} className="px-4 py-3">
                    {(c.name || c.designation) && (
                      <p className="text-sm">
                        <span className="font-medium">{c.name || "Unnamed contact"}</span>
                        {c.designation && <span className="text-[#141413]/55"> — {c.designation}</span>}
                      </p>
                    )}
                    {c.email && (
                      <div className="flex items-center gap-2">
                        <Mail className="h-3.5 w-3.5 shrink-0 text-[#141413]/40" />
                        <a href={`mailto:${c.email}`} className="min-w-0 flex-1 truncate text-sm underline decoration-[#141413]/25 underline-offset-2 hover:decoration-[#141413]">
                          {c.email}
                        </a>
                        <CopyButton text={c.email} label="email" />
                      </div>
                    )}
                    {c.phone && (
                      <div className="flex items-center gap-2">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-[#141413]/40" />
                        <a href={`tel:${c.phone}`} className="min-w-0 flex-1 truncate text-sm underline decoration-[#141413]/25 underline-offset-2 hover:decoration-[#141413]">
                          {c.phone}
                        </a>
                        <CopyButton text={c.phone} label="phone number" />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {r.socials.length > 0 && (
            <Section title="Elsewhere online">
              <ul className="flex flex-wrap gap-2">
                {r.socials.map((s) => (
                  <li key={s}>
                    <a href={s} target="_blank" rel="noopener noreferrer" title={s} className="inline-flex h-9 max-w-[16rem] items-center gap-1.5 rounded-lg border border-[#141413]/15 px-3 text-sm hover:border-[#141413]/40">
                      <span className="truncate">{domainOf(s).split("/")[0]}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#141413]/50" />
                    </a>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      </div>

      <div className="shrink-0 border-t border-[#141413]/10 bg-white px-5 py-4 sm:px-8">
        {emailState.status === "error" && (
          <p role="alert" className="mb-3 text-sm text-[#B93A1E]">
            {emailState.message}
          </p>
        )}
        <button
          type="button"
          onClick={writeEmail}
          disabled={emails.length === 0 || emailState.status === "busy"}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#141413] px-5 text-sm font-medium text-[#F3F1EC] transition-colors hover:bg-signal hover:text-[#141413] disabled:cursor-not-allowed disabled:bg-[#141413]/10 disabled:text-[#141413]/45"
        >
          {emailState.status === "busy" ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              Writing email
            </>
          ) : (
            <>
              <Mail className="h-4 w-4" />
              Write email in Gmail
            </>
          )}
        </button>
        {emails.length === 0 && <p className="mt-2 text-center text-xs text-[#141413]/55">No email address was found for this company.</p>}
      </div>
    </div>
  )
}
