"use client"

import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { COMPANY_TYPES, OUTREACH_GOALS, type SearchDetails } from "@/lib/search"

type Props = {
  details: SearchDetails
  onChange: (details: SearchDetails) => void
}

const selectClass =
  "w-full h-10 bg-background border border-input rounded-md px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary/50 transition-all cursor-pointer"

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-semibold text-muted-foreground">
        {label}
        {hint && <span className="font-normal text-muted-foreground/70"> · {hint}</span>}
      </span>
      {children}
    </label>
  )
}

/** Optional details that steer the search and personalise the outreach email. Every field may stay empty. */
export function SearchDetailsForm({ details, onChange }: Props) {
  const set = (key: keyof SearchDetails) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    onChange({ ...details, [key]: e.target.value })

  return (
    <div className="rounded-xl sm:rounded-2xl border border-border/50 bg-card/95 backdrop-blur-sm p-4 sm:p-5 shadow-lg text-left space-y-5">
      <p className="text-xs text-muted-foreground">
        All optional: fill in only what matters to you. Anything left empty is worked out from your search.
      </p>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Who are you looking for?</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Location" hint="city, state or country">
            <Input value={details.location ?? ""} onChange={set("location")} placeholder="e.g. Delhi, India" />
          </Field>
          <Field label="Industry">
            <Input value={details.industry ?? ""} onChange={set("industry")} placeholder="e.g. Sanitaryware" />
          </Field>
          <Field label="Company type">
            <select value={details.company_type ?? ""} onChange={set("company_type")} className={selectClass}>
              <option value="">Any</option>
              {COMPANY_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field label="Your goal">
            <select value={details.outreach_goal ?? ""} onChange={set("outreach_goal")} className={selectClass}>
              <option value="">Not specified</option>
              {OUTREACH_GOALS.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </Field>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">
          About you <span className="font-normal text-muted-foreground">· used to write your outreach emails</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Your name">
            <Input value={details.sender_name ?? ""} onChange={set("sender_name")} placeholder="e.g. Priya Sharma" />
          </Field>
          <Field label="Your company">
            <Input value={details.sender_company ?? ""} onChange={set("sender_company")} placeholder="e.g. Sharma Interiors" />
          </Field>
        </div>
        <Field label="What you offer or need">
          <Textarea
            value={details.sender_offer ?? ""}
            onChange={set("sender_offer")}
            rows={3}
            placeholder="e.g. We fit out bathrooms for new apartments and need a supplier for ~200 ceramic sinks a quarter."
          />
        </Field>
      </section>
    </div>
  )
}
