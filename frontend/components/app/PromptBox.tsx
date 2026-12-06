"use client"

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react"
import { CornerDownLeft } from "lucide-react"

type PromptBoxProps = {
  id: string
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  submitLabel: string
  placeholder?: string
  /** Visually hidden label for screen readers, when a visible heading names the box already. */
  ariaLabel?: string
  autoFocus?: boolean
  busy?: boolean
}

/**
 * The one place a search is written: on the landing page and in the app.
 * Enter submits, Shift+Enter adds a line, and the box grows with its text.
 */
export const PromptBox = forwardRef<HTMLTextAreaElement, PromptBoxProps>(function PromptBox(
  { id, value, onChange, onSubmit, submitLabel, placeholder, ariaLabel, autoFocus, busy },
  ref,
) {
  const inner = useRef<HTMLTextAreaElement>(null)
  useImperativeHandle(ref, () => inner.current as HTMLTextAreaElement)

  useEffect(() => {
    const el = inner.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`
  }, [value])

  const empty = !value.trim()

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!busy) onSubmit()
      }}
      className="rounded-2xl border border-[#141413]/15 bg-white p-2 shadow-[0_1px_2px_rgba(20,20,19,0.06),0_12px_32px_-12px_rgba(20,20,19,0.18)] transition-colors focus-within:border-[#141413]/50"
    >
      <textarea
        id={id}
        ref={inner}
        rows={1}
        value={value}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            if (!busy) onSubmit()
          }
        }}
        placeholder={placeholder}
        className="block max-h-[220px] w-full resize-none bg-transparent px-4 pb-2 pt-3 text-lg leading-relaxed text-[#141413] outline-none placeholder:text-[#141413]/35 focus-visible:outline-none sm:text-xl"
      />
      <div className="flex items-center justify-between gap-3 px-2 pb-1 pt-2">
        <span className="hidden items-center gap-1.5 pl-2 text-xs text-[#141413]/50 sm:flex">
          <kbd className="rounded border border-[#141413]/15 px-1.5 py-0.5 font-label text-[10px]">Enter</kbd>
          to continue
          <span className="mx-1 text-[#141413]/25" aria-hidden="true">
            /
          </span>
          <kbd className="rounded border border-[#141413]/15 px-1.5 py-0.5 font-label text-[10px]">Shift + Enter</kbd>
          new line
        </span>
        <button
          type="submit"
          disabled={busy}
          aria-disabled={empty}
          className={`ml-auto inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal ${
            empty ? "bg-[#141413]/10 text-[#141413]/45" : "bg-[#141413] text-[#F3F1EC] hover:bg-signal hover:text-[#141413]"
          }`}
        >
          {submitLabel}
          <CornerDownLeft className="h-4 w-4" />
        </button>
      </div>
    </form>
  )
})
