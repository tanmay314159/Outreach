// Shared types and helpers for a search: the optional details form, and what the backend
// returns about how the search went.

export type SearchDetails = {
  location?: string
  industry?: string
  company_type?: string
  outreach_goal?: string
  sender_name?: string
  sender_company?: string
  sender_offer?: string
}

export type SearchStep = { name: string; seconds: number }

export type SearchStats = {
  total_seconds: number
  steps: SearchStep[]
  search_queries: string[]
  results_reviewed: number
  maps_results?: number
  web_results?: number
  companies_selected: number
  pages_crawled: number
  pages_with_contacts: number
  contacts_found: number
  sites_blocked?: number
  llm_calls?: number
  llm_failed?: number
  llm_models?: Record<string, number>
  rejected: Record<string, string>
}

export type Understanding = {
  target_audience?: string
  industry?: string
  location?: string
  company_type?: string
  key_requirements?: string
  search_queries?: string[]
  fallback?: boolean
}

export type SearchInfo = {
  queryId: number | null
  query: string
  details: SearchDetails
  understanding: Understanding
  stats: SearchStats | null
  cached: boolean
}

export const DETAIL_LABELS: Record<keyof SearchDetails, string> = {
  location: "Location",
  industry: "Industry",
  company_type: "Company type",
  outreach_goal: "Goal",
  sender_name: "Your name",
  sender_company: "Your company",
  sender_offer: "What you offer / need",
}

export const COMPANY_TYPES = ["Manufacturer", "Supplier", "Distributor", "Dealer", "Retailer", "Service provider"]
export const OUTREACH_GOALS = ["Buy from them", "Sell to them", "Partner with them", "Hire them for a service"]

/** Drop empty fields so "no answer" is never sent as an empty string. */
export function cleanDetails(details: SearchDetails): SearchDetails {
  const out: SearchDetails = {}
  for (const [k, v] of Object.entries(details)) {
    if (typeof v === "string" && v.trim()) out[k as keyof SearchDetails] = v.trim()
  }
  return out
}

// localStorage keys
const PENDING_QUERY = "userQuery"
const PENDING_DETAILS = "searchDetails"
const PREFILL = "prefillSearch"

export function savePendingSearch(query: string, details: SearchDetails) {
  localStorage.setItem(PENDING_QUERY, query)
  localStorage.setItem(PENDING_DETAILS, JSON.stringify(cleanDetails(details)))
}

export function loadPendingSearch(): { query: string | null; details: SearchDetails } {
  let details: SearchDetails = {}
  try {
    details = JSON.parse(localStorage.getItem(PENDING_DETAILS) || "{}")
  } catch {}
  return { query: localStorage.getItem(PENDING_QUERY), details }
}

export type Prefill = { query: string; details: SearchDetails; from?: "landing" }

/**
 * Remember a search so the search page opens with it filled in but not run
 * ("Edit & search again", or a prompt typed on the landing page before signing in).
 */
export function savePrefill(query: string, details: SearchDetails, from?: Prefill["from"]) {
  localStorage.setItem(PREFILL, JSON.stringify({ query, details, from }))
}

/** Read the saved search without removing it (the sign-in pages show it). */
export function peekPrefill(): Prefill | null {
  const raw = localStorage.getItem(PREFILL)
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function takePrefill(): Prefill | null {
  const prefill = peekPrefill()
  localStorage.removeItem(PREFILL)
  return prefill
}

/** Build SearchInfo from an /extract or /query/{id}/responses payload. */
export function searchInfoFrom(data: any, fallbackQueryId: string | null): SearchInfo {
  return {
    queryId: data?.query_id ?? (fallbackQueryId ? parseInt(fallbackQueryId) : null),
    query: data?.query ?? "",
    details: data?.details ?? {},
    understanding: data?.understanding ?? {},
    stats: data?.stats ?? null,
    cached: !!data?.cached,
  }
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)}s`
  const m = Math.floor(seconds / 60)
  const s = Math.round(seconds % 60)
  return `${m}m ${s.toString().padStart(2, "0")}s`
}
