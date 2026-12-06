export type ContactInfo = {
  name?: string
  designation?: string
  email?: string
  phone?: string
}

export type PerSourceResult = {
  socials: string[]
  summary: string
  contacts: ContactInfo[]
  fit_score: number
  response_id?: number
  company_name?: string | null
  company_type?: string | null
  address?: string | null
  score_reasons?: string[]
  score_breakdown?: Record<string, number>
  website?: string | null
  maps_url?: string | null
  rating?: number | null
  rating_count?: number | null
}

export type Company = {
  url: string
  perSourceResult: PerSourceResult
}

export const domainOf = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")

/** Strong leads get the signal colour; the rest stay in ink so the strong ones stand out. */
export function scoreTone(score: number) {
  if (score >= 75) return { bar: "bg-signal", label: "Strong match" }
  if (score >= 55) return { bar: "bg-[#141413]", label: "Fair match" }
  return { bar: "bg-[#141413]/35", label: "Weak match" }
}
