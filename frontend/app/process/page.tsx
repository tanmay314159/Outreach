"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { API_URL } from "@/lib/api"
import { Sidebar } from "@/components/chat/Sidebar"
import { Header } from "@/components/chat/Header"
import { LoadingScreen } from "@/components/chat/LoadingScreen"
import { Button } from "@/components/ui/button"
import { loadPendingSearch, savePrefill, type SearchDetails } from "@/lib/search"

export default function ProcessPage() {
  const router = useRouter()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [details, setDetails] = useState<SearchDetails>({})
  const [startedAt] = useState(() => Date.now())
  const started = useRef(false)

  useEffect(() => {
    // Guard against running the (slow, paid) search twice.
    if (started.current) return
    started.current = true

    const token = localStorage.getItem("access_token")
    if (!token) {
      router.push("/auth/login")
      return
    }

    const pending = loadPendingSearch()
    if (!pending.query) {
      router.push("/")
      return
    }
    setQuery(pending.query)
    setDetails(pending.details)

    const run = async () => {
      try {
        const response = await fetch(`${API_URL}/extract`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ query: pending.query, details: pending.details }),
        })
        const data = await response.json().catch(() => ({}))
        if (response.status === 401) {
          router.push("/auth/login")
          return
        }
        if (!response.ok) {
          setError(data.detail || `The search failed (HTTP ${response.status}).`)
          return
        }
        localStorage.setItem("extractionResults", JSON.stringify(data))
        router.push(data.query_id ? `/results?queryId=${data.query_id}` : "/results")
      } catch (err) {
        console.error("Error fetching data:", err)
        setError("Could not reach the server. Check that the backend is running and try again.")
      }
    }

    run()
  }, [router])

  const editSearch = () => {
    savePrefill(query, details)
    router.push("/")
  }

  return (
    <div className="flex h-screen bg-background text-foreground overflow-hidden">
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col min-h-screen bg-background overflow-hidden">
        <Header showOpenSidebarButton={!sidebarOpen} onOpenSidebar={() => setSidebarOpen(true)} />
        {error ? (
          <div className="flex-1 flex items-center justify-center px-4">
            <div className="max-w-md w-full text-center space-y-4 p-6 rounded-2xl border border-border/50 bg-card/95 shadow-lg">
              <h2 className="text-xl font-bold">The search didn't finish</h2>
              {query && <p className="text-sm text-muted-foreground">&ldquo;{query}&rdquo;</p>}
              <p className="text-sm text-red-600 dark:text-red-400 break-words">{error}</p>
              <div className="flex gap-2 justify-center">
                <Button onClick={editSearch}>Edit &amp; try again</Button>
                <Button variant="outline" onClick={() => router.push("/")}>
                  New search
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <LoadingScreen query={query} details={details} startedAt={startedAt} />
        )}
      </div>
    </div>
  )
}
