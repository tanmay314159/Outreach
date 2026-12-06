"use client"

import { Suspense, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { ArrowUpRight, LogOut, Menu, Plus, Search, X } from "lucide-react"
import { API_URL } from "@/lib/api"

type HistoryItem = { id: number; query_text: string; created_at: string }

/** Send signed-out visitors to sign in. Returns whether a token is present. */
export function useRequireAuth() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!localStorage.getItem("access_token")) router.replace("/auth/login")
    else setReady(true)
  }, [router])
  return ready
}

function groupLabel(date: Date) {
  const today = new Date()
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOf(today) - startOf(date)) / 86_400_000)
  if (days <= 0) return "Today"
  if (days === 1) return "Yesterday"
  if (days < 7) return "This week"
  return date.toLocaleDateString(undefined, { month: "long", year: "numeric" })
}

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 rounded-md font-display text-[17px] font-semibold tracking-tight">
      <span className="grid h-6 w-6 place-items-center rounded-full bg-[#141413] text-[#F3F1EC]">
        <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.5} />
      </span>
      Outreach
    </Link>
  )
}

function SidebarContent({ onNavigate }: { onNavigate: () => void }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const activeId = pathname === "/results" ? params.get("queryId") : null
  const [history, setHistory] = useState<HistoryItem[] | null>(null)
  const [filter, setFilter] = useState("")
  const [email, setEmail] = useState("")

  useEffect(() => {
    setEmail(localStorage.getItem("user_email") || "")
    const token = localStorage.getItem("access_token")
    if (!token) return
    fetch(`${API_URL}/chat_history`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : []))
      .then((data: HistoryItem[]) => setHistory(data))
      .catch(() => setHistory([]))
  }, [pathname])

  const groups = useMemo(() => {
    const items = (history ?? []).filter((h) => h.query_text.toLowerCase().includes(filter.trim().toLowerCase()))
    const out: { label: string; items: HistoryItem[] }[] = []
    for (const item of items) {
      const label = groupLabel(new Date(item.created_at))
      const last = out[out.length - 1]
      if (last?.label === label) last.items.push(item)
      else out.push({ label, items: [item] })
    }
    return out
  }, [history, filter])

  const signOut = () => {
    localStorage.removeItem("access_token")
    localStorage.removeItem("user_email")
    router.push("/")
  }

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pb-3 pt-4">
        <div className="hidden h-8 items-center md:flex">
          <Logo />
        </div>
        <Link
          href="/search"
          onClick={onNavigate}
          className="mt-0 flex h-10 items-center gap-2 rounded-xl bg-[#141413] px-3.5 text-sm font-medium text-[#F3F1EC] transition-colors hover:bg-[#2a2a28] md:mt-5"
        >
          <Plus className="h-4 w-4" />
          New search
        </Link>
      </div>

      <div className="px-4 pb-2">
        <label htmlFor="history-filter" className="sr-only">
          Filter past searches
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#141413]/40" />
          <input
            id="history-filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter past searches"
            className="h-9 w-full rounded-lg border border-transparent bg-[#141413]/[0.05] pl-8 pr-3 text-sm placeholder:text-[#141413]/40 focus:border-[#141413]/20 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      <nav aria-label="Past searches" className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {history === null ? (
          <div className="space-y-2 px-2 pt-3" aria-hidden="true">
            {[70, 90, 60, 80].map((w) => (
              <div key={w} className="h-4 animate-pulse rounded bg-[#141413]/[0.06]" style={{ width: `${w}%` }} />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <p className="px-2 pt-3 text-sm text-[#141413]/55">
            {filter ? "No past searches match." : "Your searches will be listed here."}
          </p>
        ) : (
          groups.map((g) => (
            <div key={g.label} className="pt-3">
              <p className="px-2 pb-1 text-xs font-medium text-[#141413]/45">{g.label}</p>
              <ul>
                {g.items.map((item) => {
                  const active = String(item.id) === activeId
                  return (
                    <li key={item.id}>
                      <Link
                        href={`/results?queryId=${item.id}`}
                        onClick={onNavigate}
                        title={item.query_text}
                        aria-current={active ? "page" : undefined}
                        className={`relative block truncate rounded-lg px-2 py-1.5 text-sm transition-colors ${
                          active ? "bg-white font-medium text-[#141413] shadow-[0_1px_2px_rgba(20,20,19,0.06)]" : "text-[#141413]/75 hover:bg-[#141413]/[0.05] hover:text-[#141413]"
                        }`}
                      >
                        {active && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-signal" />}
                        {item.query_text}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))
        )}
      </nav>

      <div className="flex items-center gap-2 border-t border-[#141413]/10 px-4 py-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#141413]/10 text-xs font-semibold">
          {(email[0] || "U").toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-[#141413]/70" title={email}>
          {email || "Signed in"}
        </span>
        <button
          type="button"
          onClick={signOut}
          title="Sign out"
          aria-label="Sign out"
          className="grid h-8 w-8 place-items-center rounded-lg text-[#141413]/55 transition-colors hover:bg-[#141413]/[0.06] hover:text-[#141413]"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

/** Sidebar (search history, account) plus the page. On small screens the sidebar is a drawer. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const [drawer, setDrawer] = useState(false)
  const pathname = usePathname()

  useEffect(() => setDrawer(false), [pathname])

  useEffect(() => {
    if (!drawer) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [drawer])

  return (
    <div className="flex h-dvh overflow-hidden bg-[#F3F1EC] text-[#141413]">
      <aside className="hidden w-[264px] shrink-0 border-r border-[#141413]/10 bg-[#ECE9E2] md:block">
        <Suspense>
          <SidebarContent onNavigate={() => {}} />
        </Suspense>
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-[#141413]/30" onClick={() => setDrawer(false)} />
          <aside className="app-panel-in absolute inset-y-0 left-0 flex w-[min(300px,85vw)] flex-col bg-[#ECE9E2] shadow-xl">
            <div className="flex h-14 items-center justify-between px-4">
              <Logo />
              <button
                type="button"
                onClick={() => setDrawer(false)}
                aria-label="Close menu"
                className="grid h-9 w-9 place-items-center rounded-lg hover:bg-[#141413]/[0.06]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <Suspense>
                <SidebarContent onNavigate={() => setDrawer(false)} />
              </Suspense>
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[#141413]/10 px-3 md:hidden">
          <button
            type="button"
            onClick={() => setDrawer(true)}
            aria-label="Open menu"
            className="grid h-10 w-10 place-items-center rounded-lg hover:bg-[#141413]/[0.06]"
          >
            <Menu className="h-5 w-5" />
          </button>
          <Logo />
        </header>
        <main className="min-h-0 flex-1">{children}</main>
      </div>
    </div>
  )
}
