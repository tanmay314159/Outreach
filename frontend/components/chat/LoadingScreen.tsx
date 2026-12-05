"use client"

import { useState, useEffect } from "react"
import { Check } from "lucide-react"
import { DETAIL_LABELS, cleanDetails, formatDuration, type SearchDetails } from "@/lib/search"

// The backend's steps, in order, with a rough typical duration in seconds. The server doesn't
// report progress while it works, so the highlighted step is an estimate; real timings are shown
// on the results page.
const loadingSteps = [
  { message: "Understanding your request", icon: "🧠", typical: 2 },
  { message: "Searching Google Maps & the web", icon: "🔍", typical: 3 },
  { message: "Picking matching companies", icon: "🎯", typical: 4 },
  { message: "Reading company websites", icon: "📄", typical: 25 },
  { message: "Extracting contacts", icon: "👥", typical: 4 },
  { message: "Scoring leads", icon: "✨", typical: 1 },
]

type LoadingScreenProps = {
  query?: string
  details?: SearchDetails
  startedAt?: number
}

export function LoadingScreen({ query, details, startedAt }: LoadingScreenProps) {
  const [now, setNow] = useState(() => Date.now())
  const start = startedAt ?? now

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(interval)
  }, [])

  const elapsed = Math.max(0, (now - start) / 1000)
  let currentStep = loadingSteps.length - 1
  let acc = 0
  for (let i = 0; i < loadingSteps.length; i++) {
    acc += loadingSteps[i].typical
    if (elapsed < acc) {
      currentStep = i
      break
    }
  }
  const filled = Object.entries(cleanDetails(details ?? {})) as [keyof SearchDetails, string][]

  return (
    <div className="flex-1 flex flex-col items-center px-4 sm:px-6 md:px-8 py-8 sm:py-12 relative overflow-y-auto">
      {/* Animated background */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/3 left-1/3 w-48 h-48 sm:w-72 sm:h-72 md:w-96 md:h-96 bg-primary/5 rounded-full blur-3xl animate-pulse"></div>
        <div className="absolute bottom-1/3 right-1/3 w-48 h-48 sm:w-72 sm:h-72 md:w-96 md:h-96 bg-accent/5 rounded-full blur-3xl animate-pulse delay-1000"></div>
      </div>

      <div className="text-center relative z-10 max-w-md w-full my-auto">
        {/* Animated spinner */}
        <div className="relative w-16 h-16 sm:w-20 sm:h-20 mx-auto mb-6">
          <div className="absolute inset-0 border-2 sm:border-4 border-muted rounded-full"></div>
          <div className="absolute inset-0 border-2 sm:border-4 border-t-primary border-r-primary rounded-full animate-spin"></div>
          <div className="absolute inset-0 flex items-center justify-center text-2xl sm:text-3xl">
            {loadingSteps[currentStep].icon}
          </div>
        </div>

        <h2 className="text-xl sm:text-2xl font-bold mb-1 px-2">Finding your leads</h2>
        <p className="text-sm text-muted-foreground mb-5 tabular-nums">
          {formatDuration(elapsed)} elapsed · usually under a minute
        </p>

        {/* The request being processed */}
        {query && (
          <div className="mb-6 p-3 sm:p-4 rounded-lg bg-muted/30 border border-border/50 text-left">
            <p className="text-sm font-medium break-words">&ldquo;{query}&rdquo;</p>
            {filled.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {filled.map(([k, v]) => (
                  <span key={k} className="px-2 py-0.5 rounded-full text-[11px] bg-primary/10 text-primary max-w-full truncate" title={`${DETAIL_LABELS[k]}: ${v}`}>
                    {DETAIL_LABELS[k]}: {v}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Steps */}
        <ol className="space-y-2 text-left">
          {loadingSteps.map((step, index) => (
            <li
              key={step.message}
              className={`flex items-center gap-3 text-sm transition-colors ${
                index === currentStep ? "text-foreground font-medium" : index < currentStep ? "text-muted-foreground" : "text-muted-foreground/50"
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 ${
                  index < currentStep ? "bg-primary/15 text-primary" : index === currentStep ? "border-2 border-primary border-t-transparent animate-spin" : "border border-border"
                }`}
              >
                {index < currentStep && <Check className="w-3 h-3" />}
              </span>
              {step.message}
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
