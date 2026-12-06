"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ChevronDown, X } from "lucide-react"
import { AppShell, useRequireAuth } from "@/components/app/AppShell"
import { PromptBox } from "@/components/app/PromptBox"
import { SearchDetailsForm } from "@/components/app/SearchDetailsForm"
import { cleanDetails, savePendingSearch, takePrefill, type SearchDetails } from "@/lib/search"

const EXAMPLES = [
  "Ceramic sanitaryware dealers in Delhi",
  "Steel pipe distributors in Pune I can sell valves to",
  "Packaging manufacturers in Ahmedabad",
]

export default function SearchPage() {
  const router = useRouter()
  const ready = useRequireAuth()
  const [input, setInput] = useState("")
  const [details, setDetails] = useState<SearchDetails>({})
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [notice, setNotice] = useState<"landing" | "edit" | null>(null)
  const [nudge, setNudge] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const filledCount = Object.keys(cleanDetails(details)).length

  useEffect(() => {
    if (!ready) return
    // Coming from the landing page or "Edit search": start with that search filled in, not run.
    const prefill = takePrefill()
    if (prefill) {
      setInput(prefill.query || "")
      setDetails(prefill.details || {})
      if (Object.keys(cleanDetails(prefill.details || {})).length > 0) setDetailsOpen(true)
      setNotice(prefill.from === "landing" ? "landing" : "edit")
    }
    requestAnimationFrame(() => {
      const el = inputRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    })
  }, [ready])

  const submit = () => {
    if (!input.trim()) {
      setNudge(true)
      inputRef.current?.focus()
      return
    }
    savePendingSearch(input.trim(), details)
    router.push("/process")
  }

  if (!ready) return null

  return (
    <AppShell>
      <div className="h-full overflow-y-auto">
        <div className="mx-auto w-full max-w-[880px] px-5 pb-20 pt-12 sm:px-10 sm:pt-20">
          <h1 className="font-display text-[clamp(2.25rem,5vw,3.5rem)] font-medium leading-[1] tracking-[-0.04em]">
            Who are you looking for?
          </h1>
          <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-[#141413]/65">
            Describe the companies in a sentence: what they do, where they are, and what you want from them.
          </p>

          {notice && (
            <div role="status" className="app-fade-in mt-8 flex items-start gap-3 rounded-xl border-l-2 border-signal bg-white px-4 py-3 text-sm">
              <p className="flex-1 text-[#141413]/70">
                <span className="font-medium text-[#141413]">
                  {notice === "landing" ? "Here's the search you started." : "Your last search is ready to edit."}
                </span>{" "}
                Check it, change anything, then press Enter to run it.
              </p>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Dismiss"
                className="-m-1 grid h-7 w-7 place-items-center rounded-md text-[#141413]/50 hover:bg-[#141413]/[0.06] hover:text-[#141413]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="mt-8">
            <PromptBox
              id="search-input"
              ref={inputRef}
              value={input}
              onChange={(v) => {
                setInput(v)
                if (nudge) setNudge(false)
              }}
              onSubmit={submit}
              submitLabel="Find leads"
              ariaLabel="Who are you looking for?"
              placeholder="e.g. Steel pipe distributors in Pune I can sell valves to"
            />
            {nudge && (
              <p role="alert" className="mt-2 text-sm text-[#B93A1E]">
                Write a sentence about the companies first.
              </p>
            )}
          </div>

          {!input.trim() && (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="text-sm text-[#141413]/50">Try</span>
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setInput(ex)
                    inputRef.current?.focus()
                  }}
                  className="rounded-full border border-[#141413]/15 px-3.5 py-1.5 text-sm text-[#141413]/70 transition-colors hover:border-[#141413]/40 hover:text-[#141413]"
                >
                  {ex}
                </button>
              ))}
            </div>
          )}

          <div className="mt-10 border-t border-[#141413]/10 pt-5">
            <button
              type="button"
              onClick={() => setDetailsOpen((o) => !o)}
              aria-expanded={detailsOpen}
              aria-controls="search-details"
              className="-mx-2 inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-[#141413] hover:bg-[#141413]/[0.05]"
            >
              <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${detailsOpen ? "rotate-180" : ""}`} />
              More control
              {filledCount > 0 ? (
                <span className="font-normal text-[#141413]/50">{filledCount} set</span>
              ) : (
                <span className="hidden font-normal text-[#141413]/50 sm:inline">location, company type, your details</span>
              )}
            </button>
            <div id="search-details" hidden={!detailsOpen} className="mt-4">
              {detailsOpen && <SearchDetailsForm details={details} onChange={setDetails} />}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  )
}
