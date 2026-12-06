"use client"

import { useState } from "react"
import { ChevronDown } from "lucide-react"
import { formatDuration, type SearchInfo } from "@/lib/search"
import { domainOf } from "@/components/app/leads"

/** "How we searched": how the AI read the request, the searches run, timings and what was left out. */
export function SearchReport({ info }: { info: SearchInfo }) {
  const [open, setOpen] = useState(false)
  const { stats, understanding } = info
  const rejected = Object.entries(stats?.rejected ?? {})
  if (!stats && !understanding?.target_audience) return null

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="search-report"
        className="-mx-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-[#141413]/65 hover:bg-[#141413]/[0.05] hover:text-[#141413]"
      >
        <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        How we searched
      </button>

      {open && (
        <div id="search-report" className="app-fade-in mt-3 space-y-6 rounded-xl bg-white p-5 text-sm">
          {understanding?.target_audience && (
            <section>
              <h3 className="mb-2 font-medium">How the AI read your request</h3>
              {understanding.fallback && (
                <p className="mb-2 text-[#B93A1E]">The AI couldn&apos;t be reached, so your words were searched as typed.</p>
              )}
              <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1.5">
                {[
                  ["Looking for", understanding.target_audience],
                  ["Industry", understanding.industry],
                  ["Company type", understanding.company_type],
                  ["Location", understanding.location],
                  ["Requirements", understanding.key_requirements],
                ]
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-[#141413]/55">{k}</dt>
                      <dd className="break-words">{v}</dd>
                    </div>
                  ))}
              </dl>
            </section>
          )}

          {stats && stats.search_queries.length > 0 && (
            <section>
              <h3 className="mb-2 font-medium">Searches run</h3>
              <ul className="space-y-1 text-[#141413]/70">
                {stats.search_queries.map((q) => (
                  <li key={q} className="break-words">
                    {q}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {stats && stats.steps.length > 0 && (
            <section>
              <h3 className="mb-2 font-medium">Time per step</h3>
              <ul className="max-w-sm space-y-1">
                {stats.steps.map((s) => (
                  <li key={s.name} className="flex justify-between gap-4">
                    <span className="text-[#141413]/65">{s.name}</span>
                    <span className="tabular-nums">{formatDuration(s.seconds)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[#141413]/60">
                {stats.companies_selected} companies picked from {stats.results_reviewed} search results. {stats.pages_with_contacts} of{" "}
                {stats.pages_crawled} pages had an email or phone number.
                {!!stats.sites_blocked && (
                  <>
                    {" "}
                    {stats.sites_blocked} {stats.sites_blocked === 1 ? "site" : "sites"} blocked the crawler, so a saved copy was read.
                  </>
                )}
              </p>
              {stats.llm_calls !== undefined && (
                <p className="mt-1 text-[#141413]/60">
                  {stats.llm_calls} AI {stats.llm_calls === 1 ? "request" : "requests"}
                  {!!stats.llm_failed && <>, {stats.llm_failed} passed to another model after rate limits</>}
                  {stats.llm_models && Object.keys(stats.llm_models).length > 0 && (
                    <>
                      {" "}
                      ({Object.entries(stats.llm_models)
                        .map(([m, n]) => `${m.split("/").slice(1).join("/")} ×${n}`)
                        .join(", ")})
                    </>
                  )}
                  .
                </p>
              )}
            </section>
          )}

          {rejected.length > 0 && (
            <section>
              <h3 className="mb-2 font-medium">Left out ({rejected.length})</h3>
              <ul className="space-y-1.5">
                {rejected.map(([url, reason]) => (
                  <li key={url} className="break-words">
                    <a href={url} target="_blank" rel="noopener noreferrer" className="underline decoration-[#141413]/25 underline-offset-2 hover:decoration-[#141413]">
                      {domainOf(url)}
                    </a>
                    {reason && <span className="text-[#141413]/60">: {reason}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
