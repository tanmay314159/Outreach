"use client"

import { useEffect, useState } from "react"
import { peekPrefill } from "@/lib/search"

/** On the sign-in pages: the prompt typed on the landing page, kept for after sign-in. */
export function PendingPrompt() {
  const [query, setQuery] = useState<string | null>(null)

  useEffect(() => {
    const prefill = peekPrefill()
    if (prefill?.from === "landing" && prefill.query) setQuery(prefill.query)
  }, [])

  if (!query) return null

  return (
    <div className="mb-8 rounded-xl border-l-2 border-signal bg-white px-4 py-3">
      <p className="text-sm text-[#141413]/60">Your search is saved. You&apos;ll check it before it runs.</p>
      <p className="mt-1 line-clamp-2 font-display text-[17px] font-medium tracking-tight">&ldquo;{query}&rdquo;</p>
    </div>
  )
}
