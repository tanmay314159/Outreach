"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowUpRight, Eye, EyeOff } from "lucide-react"
import { API_URL } from "@/lib/api"
import { PendingPrompt } from "@/components/PendingPrompt"

const MIN_PASSWORD = 8

const field =
  "h-11 w-full rounded-xl border bg-white px-3.5 text-[15px] text-[#141413] placeholder:text-[#141413]/35 transition-colors focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-signal"

/** Sign in and sign up share one form; after either, the app opens on the search page. */
export function AuthForm({ mode }: { mode: "signin" | "signup" }) {
  const router = useRouter()
  const signup = mode === "signup"
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [show, setShow] = useState(false)
  const [touched, setTouched] = useState({ email: false, password: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (localStorage.getItem("access_token")) router.replace("/search")
  }, [router])

  const emailError = !/^\S+@\S+\.\S+$/.test(email.trim()) ? "Enter an email address like name@company.com." : ""
  const passwordError = !password
    ? "Enter your password."
    : signup && password.length < MIN_PASSWORD
      ? `Use at least ${MIN_PASSWORD} characters.`
      : ""

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setTouched({ email: true, password: true })
    if (emailError || passwordError) return
    setBusy(true)
    setError("")
    try {
      const response = signup
        ? await fetch(`${API_URL}/signup`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: email.trim(), password }),
          })
        : await fetch(`${API_URL}/signin`, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ username: email.trim(), password }),
          })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        const detail = typeof data.detail === "string" ? data.detail : ""
        setError(
          detail === "Email already registered"
            ? "An account with this email already exists. Sign in instead."
            : response.status === 401 || /incorrect/i.test(detail)
              ? "That email and password don't match an account. Check them and try again."
              : detail || `${signup ? "Sign-up" : "Sign-in"} didn't work (error ${response.status}). Try again.`,
        )
        return
      }
      localStorage.setItem("access_token", data.access_token)
      localStorage.setItem("user_email", email.trim())
      router.push("/search")
    } catch {
      setError("The server can't be reached. Check that the backend is running, then try again.")
    } finally {
      setBusy(false)
    }
  }

  const showEmailError = touched.email && emailError
  const showPasswordError = touched.password && passwordError

  return (
    <div className="flex min-h-dvh flex-col bg-[#F3F1EC] text-[#141413]">
      <header className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2 rounded-md font-display text-[17px] font-semibold tracking-tight">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-[#141413] text-[#F3F1EC]">
            <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.5} />
          </span>
          Outreach
        </Link>
        <p className="text-sm text-[#141413]/60">
          {signup ? "Have an account? " : "New here? "}
          <Link href={signup ? "/auth/login" : "/auth/signup"} className="font-medium text-[#141413] underline decoration-[#141413]/30 underline-offset-4 hover:decoration-[#141413]">
            {signup ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </header>

      <main className="flex flex-1 items-start justify-center px-5 pb-16 pt-10 sm:items-center sm:pt-0">
        <div className="w-full max-w-[400px]">
          <h1 className="font-display text-[clamp(2.25rem,6vw,3rem)] font-medium leading-[1] tracking-[-0.04em]">
            {signup ? "Create your account" : "Welcome back"}
          </h1>
          <p className="mt-3 text-[15px] text-[#141413]/60">
            {signup ? "Free to use. Your searches are saved to your account." : "Sign in to see your searches and leads."}
          </p>

          <div className="mt-8">
            <PendingPrompt />
          </div>

          <form onSubmit={submit} noValidate className="space-y-5">
            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-sm font-medium">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setError("")
                }}
                onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                aria-invalid={!!showEmailError}
                aria-describedby={showEmailError ? "email-error" : undefined}
                placeholder="name@company.com"
                className={`${field} ${showEmailError ? "border-[#B93A1E]" : "border-[#141413]/15 hover:border-[#141413]/30 focus:border-[#141413]/50"}`}
              />
              {showEmailError && (
                <p id="email-error" className="text-sm text-[#B93A1E]">
                  {emailError}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-sm font-medium">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={show ? "text" : "password"}
                  autoComplete={signup ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    setError("")
                  }}
                  onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                  aria-invalid={!!showPasswordError}
                  aria-describedby={showPasswordError ? "password-error" : signup ? "password-hint" : undefined}
                  className={`${field} pr-12 ${showPasswordError ? "border-[#B93A1E]" : "border-[#141413]/15 hover:border-[#141413]/30 focus:border-[#141413]/50"}`}
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? "Hide password" : "Show password"}
                  title={show ? "Hide password" : "Show password"}
                  className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[#141413]/50 hover:bg-[#141413]/[0.06] hover:text-[#141413]"
                >
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {showPasswordError ? (
                <p id="password-error" className="text-sm text-[#B93A1E]">
                  {passwordError}
                </p>
              ) : (
                signup && (
                  <p id="password-hint" className="text-sm text-[#141413]/50">
                    At least {MIN_PASSWORD} characters.
                  </p>
                )
              )}
            </div>

            {error && (
              <p role="alert" className="rounded-xl border-l-2 border-[#B93A1E] bg-white px-4 py-3 text-sm text-[#141413]/80">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#141413] text-sm font-medium text-[#F3F1EC] transition-colors hover:bg-signal hover:text-[#141413] disabled:opacity-60"
            >
              {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
              {signup ? (busy ? "Creating account" : "Create account") : busy ? "Signing in" : "Sign in"}
            </button>
          </form>
        </div>
      </main>
    </div>
  )
}
