"use client"

import { COMPANY_TYPES, OUTREACH_GOALS, type SearchDetails } from "@/lib/search"

type Props = {
  details: SearchDetails
  onChange: (details: SearchDetails) => void
}

const control =
  "h-10 w-full rounded-lg border border-[#141413]/15 bg-white px-3 text-sm text-[#141413] placeholder:text-[#141413]/35 transition-colors hover:border-[#141413]/30 focus:border-[#141413]/50 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-signal"

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-[#141413]">
        {label}
        {hint && <span className="ml-1.5 font-normal text-[#141413]/50">{hint}</span>}
      </label>
      {children}
    </div>
  )
}

/** Optional details that steer the search and personalise the outreach email. Every field may stay empty. */
export function SearchDetailsForm({ details, onChange }: Props) {
  const set = (key: keyof SearchDetails) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    onChange({ ...details, [key]: e.target.value })

  return (
    <div className="app-fade-in grid gap-8 rounded-2xl border border-[#141413]/10 bg-white/60 p-5 sm:p-6 lg:grid-cols-2">
      <fieldset className="space-y-4">
        <legend className="font-display text-lg font-medium tracking-tight">The companies</legend>
        <p className="-mt-2 text-sm text-[#141413]/60">Anything you set here overrides what the AI reads from your sentence.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="d-location" label="Location" hint="city or country">
            <input id="d-location" className={control} value={details.location ?? ""} onChange={set("location")} placeholder="Delhi, India" />
          </Field>
          <Field id="d-industry" label="Industry">
            <input id="d-industry" className={control} value={details.industry ?? ""} onChange={set("industry")} placeholder="Sanitaryware" />
          </Field>
          <Field id="d-type" label="Company type">
            <select id="d-type" className={`${control} cursor-pointer`} value={details.company_type ?? ""} onChange={set("company_type")}>
              <option value="">Any type</option>
              {COMPANY_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field id="d-goal" label="Your goal">
            <select id="d-goal" className={`${control} cursor-pointer`} value={details.outreach_goal ?? ""} onChange={set("outreach_goal")}>
              <option value="">Not set</option>
              {OUTREACH_GOALS.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </Field>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="font-display text-lg font-medium tracking-tight">You, for the email</legend>
        <p className="-mt-2 text-sm text-[#141413]/60">Used to write each first email in your name.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="d-name" label="Your name">
            <input id="d-name" className={control} value={details.sender_name ?? ""} onChange={set("sender_name")} placeholder="Priya Sharma" autoComplete="name" />
          </Field>
          <Field id="d-company" label="Your company">
            <input id="d-company" className={control} value={details.sender_company ?? ""} onChange={set("sender_company")} placeholder="Sharma Interiors" autoComplete="organization" />
          </Field>
        </div>
        <Field id="d-offer" label="What you offer or need">
          <textarea
            id="d-offer"
            rows={3}
            className={`${control} h-auto resize-y py-2.5 leading-relaxed`}
            value={details.sender_offer ?? ""}
            onChange={set("sender_offer")}
            placeholder="We fit out bathrooms for new apartments and need about 200 ceramic basins a quarter."
          />
        </Field>
      </fieldset>
    </div>
  )
}
