"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ChevronDown, Clock, Globe, FileText, Users, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DETAIL_LABELS, cleanDetails, formatDuration, savePrefill, type SearchDetails, type SearchInfo } from "@/lib/search"

function Stat({ icon: Icon, value, label }: { icon: typeof Clock; value: string | number; label: string }) {
  return (
    <div className="flex items-center gap-1.5 text-xs sm:text-sm">
      <Icon className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
      <span className="font-semibold tabular-nums">{value}</span>
      <span className="text-muted-foreground">{label}</span>
    </div>
  )
}

/** The original request, the details given, and how the search went. Shown above the results. */
export function SearchSummary({ info }: { info: SearchInfo }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const { stats, understanding } = info
  const filled = Object.entries(cleanDetails(info.details)) as [keyof SearchDetails, string][]
  const rejected = Object.entries(stats?.rejected ?? {})

  const editSearch = () => {
    savePrefill(info.query, info.details)
    router.push("/")
  }

  if (!info.query) return null

  return (
    <div className="rounded-xl sm:rounded-2xl border border-border/50 bg-card/95 backdrop-blur-sm p-4 sm:p-5 shadow-sm space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">You asked</p>
          <p className="text-sm sm:text-base font-medium break-words">&ldquo;{info.query}&rdquo;</p>
        </div>
        <Button variant="outline" size="sm" onClick={editSearch} className="flex-shrink-0 gap-1.5 rounded-lg">
          <Pencil className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Edit &amp; search again</span>
          <span className="sm:hidden">Edit</span>
        </Button>
      </div>

      {filled.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {filled.map(([k, v]) => (
            <span key={k} className="px-2 py-0.5 rounded-full text-[11px] sm:text-xs bg-primary/10 text-primary max-w-full truncate" title={`${DETAIL_LABELS[k]}: ${v}`}>
              {DETAIL_LABELS[k]}: {v}
            </span>
          ))}
        </div>
      )}

      {stats && (
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1">
          <Stat icon={Clock} value={formatDuration(stats.total_seconds)} label={info.cached ? "(earlier run)" : "total"} />
          {stats.maps_results ? (
            <Stat icon={Globe} value={stats.maps_results} label={`Google Maps businesses${stats.web_results ? ` + ${stats.web_results} web results` : ""}`} />
          ) : (
            <Stat icon={Globe} value={stats.results_reviewed} label="search results reviewed" />
          )}
          <Stat icon={FileText} value={stats.pages_crawled} label="pages browsed" />
          <Stat icon={Users} value={stats.contacts_found} label={stats.contacts_found === 1 ? "contact found" : "contacts found"} />
        </div>
      )}

      {(stats || understanding?.target_audience) && (
        <div>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
            aria-expanded={open}
          >
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
            {open ? "Hide how we searched" : "How we searched"}
          </button>

          {open && (
            <div className="mt-3 space-y-4 text-xs sm:text-sm">
              {understanding?.target_audience && (
                <section>
                  <h4 className="font-semibold mb-1.5">How the AI read your request</h4>
                  {understanding.fallback && (
                    <p className="text-yellow-600 dark:text-yellow-400 mb-1.5">
                      The AI couldn&apos;t be reached, so your words were searched as typed.
                    </p>
                  )}
                  <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1">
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
                          <dt className="text-muted-foreground">{k}</dt>
                          <dd className="break-words">{v}</dd>
                        </div>
                      ))}
                  </dl>
                </section>
              )}

              {stats && stats.search_queries.length > 0 && (
                <section>
                  <h4 className="font-semibold mb-1.5">Web searches run</h4>
                  <ul className="list-disc pl-5 space-y-0.5 text-muted-foreground">
                    {stats.search_queries.map((q) => (
                      <li key={q} className="break-words">{q}</li>
                    ))}
                  </ul>
                </section>
              )}

              {stats && stats.steps.length > 0 && (
                <section>
                  <h4 className="font-semibold mb-1.5">Time per step</h4>
                  <ul className="space-y-1">
                    {stats.steps.map((s) => (
                      <li key={s.name} className="flex items-center gap-2">
                        <span className="flex-1 text-muted-foreground">{s.name}</span>
                        <span className="tabular-nums">{formatDuration(s.seconds)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-muted-foreground">
                    {stats.companies_selected} companies picked from {stats.results_reviewed} search results ·{" "}
                    {stats.pages_with_contacts} of {stats.pages_crawled} pages had an email or phone number
                    {!!stats.sites_blocked && (
                      <> · {stats.sites_blocked} {stats.sites_blocked === 1 ? "site" : "sites"} couldn&apos;t be read directly, so a saved copy was used</>
                    )}
                  </p>
                  {stats.llm_calls !== undefined && (
                    <p className="mt-1 text-muted-foreground">
                      {stats.llm_calls} AI {stats.llm_calls === 1 ? "request" : "requests"}
                      {!!stats.llm_failed && <> ({stats.llm_failed} refused for rate limits and passed to another model)</>}
                      {stats.llm_models && Object.keys(stats.llm_models).length > 0 && (
                        <>
                          {" "}·{" "}
                          {Object.entries(stats.llm_models)
                            .map(([m, n]) => `${m.split("/").slice(1).join("/")} ×${n}`)
                            .join(", ")}
                        </>
                      )}
                    </p>
                  )}
                </section>
              )}

              {rejected.length > 0 && (
                <section>
                  <h4 className="font-semibold mb-1.5">Left out ({rejected.length})</h4>
                  <ul className="space-y-1.5">
                    {rejected.map(([url, reason]) => (
                      <li key={url} className="break-words">
                        <a href={url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                          {url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                        </a>
                        {reason && <span className="text-muted-foreground"> — {reason}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
