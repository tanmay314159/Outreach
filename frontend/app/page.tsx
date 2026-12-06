"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowRight, ArrowUpRight, Mail, MapPin, Phone, ScanSearch, Sparkles, Star } from "lucide-react"
import { savePrefill } from "@/lib/search"
import { PromptBox } from "@/components/app/PromptBox"


const EXAMPLES = [
  "Ceramic sanitaryware dealers in Delhi",
  "Steel pipe distributors in Pune I can sell valves to",
  "Packaging manufacturers in Ahmedabad",
  "Interior design studios in Bengaluru",
  "Organic spice exporters in Kochi",
  "CNC machining job shops in Coimbatore",
]

const STEPS = [
  {
    n: "01",
    name: "Understand",
    title: "Your sentence becomes a brief.",
    body: "The AI reads your request and works out who you are looking for: the industry, the location, the kind of company, and three search queries to run. Anything you fill in yourself overrides its guesses.",
    meta: "Target · industry · location · 3 queries",
  },
  {
    n: "02",
    name: "Search",
    title: "Google Maps first, then the web.",
    body: "Businesses come from Google Maps with their phone, address, website, category and rating, even if they have no website. Web search tops up the list when Maps finds too few.",
    meta: "Serper Maps · Tavily web search",
  },
  {
    n: "03",
    name: "Pick",
    title: "Real companies only.",
    body: "Directories, marketplaces, blogs and businesses outside your country are left out. Up to five matching companies are kept, and you see the reason each one was dropped.",
    meta: "Up to 5 kept · reasons for the rest",
  },
  {
    n: "04",
    name: "Read",
    title: "Every site, read in parallel.",
    body: "The homepage plus up to four contact and about pages per company. When a site blocks the crawler, a saved copy of its pages is used instead.",
    meta: "Homepage + 4 pages each",
  },
  {
    n: "05",
    name: "Extract",
    title: "Contacts you can trust.",
    body: "Emails, phones and named people are read from the pages, then checked: an email or phone the AI suggests is kept only if it actually appears on the site.",
    meta: "Checked against the source",
  },
  {
    n: "06",
    name: "Score",
    title: "A score with its reasons.",
    body: "Each lead gets 0 to 100 for match, location, whether you can reach them, and Google presence, and a first email written in your name for your goal.",
    meta: "Match 45 · location 25 · reach 20 · presence 10",
  },
]

const STATS = [
  { value: "~30", unit: "s", label: "for a typical search, start to finish" },
  { value: "5", unit: "", label: "vetted companies per search, not a raw dump" },
  { value: "0–100", unit: "", label: "lead score, with the reasons shown" },
  { value: "~7", unit: "", label: "AI calls per search, on free tiers" },
]

export default function LandingPage() {
  const router = useRouter()
  const [prompt, setPrompt] = useState("")
  const [signedIn, setSignedIn] = useState(false)
  const [step, setStep] = useState(0)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    setSignedIn(!!localStorage.getItem("access_token"))
  }, [])

  // Fade sections in as they scroll into view.
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>("[data-reveal]")
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("is-visible")
            io.unobserve(e.target)
          }
        }),
      { threshold: 0.15 },
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])

  const submit = () => {
    const query = prompt.trim()
    if (!query) {
      inputRef.current?.focus()
      return
    }
    // Saved, not run: the search page shows it so the user can check it first.
    savePrefill(query, {}, "landing")
    router.push(signedIn ? "/search" : "/auth/signup")
  }

  const focusPrompt = () => {
    document.getElementById("top")?.scrollIntoView({ behavior: "smooth" })
    setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 350)
  }

  const active = STEPS[step]

  return (
    <div className={`landing min-h-screen bg-[#F3F1EC] text-[#141413] antialiased`}>
      {/* Nav */}
      <header className="sticky top-0 z-50 border-b border-[#141413]/10 bg-[#F3F1EC]/90 backdrop-blur-md">
        <nav className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-5 sm:px-8">
          <Link href="/" className="flex items-center gap-2 font-display text-[17px] font-semibold tracking-tight">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-[#141413] text-[#F3F1EC]">
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.5} />
            </span>
            Outreach
          </Link>
          <div className="flex items-center gap-1 sm:gap-2">
            <a href="#how" className="hidden rounded-full px-3.5 py-2 text-sm text-[#141413]/70 hover:text-[#141413] sm:block">
              How it works
            </a>
            <a href="#what" className="hidden rounded-full px-3.5 py-2 text-sm text-[#141413]/70 hover:text-[#141413] sm:block">
              What you get
            </a>
            {signedIn ? (
              <Link href="/search" className="rounded-full bg-[#141413] px-4 py-2 text-sm font-medium text-[#F3F1EC] hover:bg-[#2a2a28]">
                Open app
              </Link>
            ) : (
              <>
                <Link href="/auth/login" className="rounded-full px-3.5 py-2 text-sm text-[#141413]/70 hover:text-[#141413]">
                  Sign in
                </Link>
                <Link href="/auth/signup" className="rounded-full bg-[#141413] px-4 py-2 text-sm font-medium text-[#F3F1EC] hover:bg-[#2a2a28]">
                  Get started
                </Link>
              </>
            )}
          </div>
        </nav>
      </header>

      <main>
        {/* Hero */}
        <section id="top" className="mx-auto max-w-[1200px] px-5 pb-16 pt-16 sm:px-8 sm:pt-24 lg:pt-28">
          <p className="hero-line font-label text-xs uppercase tracking-[0.14em] text-[#141413]/60" style={{ animationDelay: "0ms" }}>
            <span className="mr-2 inline-block h-1.5 w-1.5 -translate-y-px rounded-full bg-[#FF5B2E] align-middle" />
            B2B leads, from one sentence
          </p>
          <h1 className="mt-6 font-display text-[clamp(2.75rem,8vw,7rem)] font-medium leading-[0.95] tracking-[-0.045em]">
            <span className="hero-line block" style={{ animationDelay: "80ms" }}>
              Describe the buyer.
            </span>
            <span className="hero-line block text-[#141413]/35" style={{ animationDelay: "180ms" }}>
              Get the leads.
            </span>
          </h1>
          <p className="hero-line mt-7 max-w-xl text-[17px] leading-relaxed text-[#141413]/70" style={{ animationDelay: "280ms" }}>
            Outreach searches Google Maps and the web, reads each company&apos;s site for real contacts, scores every
            lead with its reasons, and writes the first email for you.
          </p>

          {/* Prompt */}
          <div className="hero-line mt-10 max-w-3xl" style={{ animationDelay: "380ms" }}>
            <label htmlFor="landing-prompt" className="font-label text-xs uppercase tracking-[0.14em] text-[#141413]/60">
              Who are you looking for?
            </label>
            <div className="mt-3">
              <PromptBox
                id="landing-prompt"
                ref={inputRef}
                value={prompt}
                onChange={setPrompt}
                onSubmit={submit}
                submitLabel="Find leads"
                placeholder="e.g. Steel pipe distributors in Pune I can sell valves to"
              />
            </div>
            <p className="mt-3 text-sm text-[#141413]/55">
              {signedIn
                ? "Nothing runs yet. You'll check your search before it starts."
                : "Nothing runs yet. Create a free account, then check your search before it starts."}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {EXAMPLES.slice(0, 3).map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setPrompt(ex)
                    inputRef.current?.focus()
                  }}
                  className="rounded-full border border-[#141413]/15 bg-transparent px-3.5 py-1.5 text-sm text-[#141413]/70 transition-colors hover:border-[#141413]/40 hover:text-[#141413]"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Marquee of example searches */}
        <div className="overflow-hidden border-y border-[#141413]/10 py-5" aria-hidden="true">
          <div className="marquee flex w-max">
            {[...EXAMPLES, ...EXAMPLES].map((ex, i) => (
              <span key={i} className="flex items-center gap-10 whitespace-nowrap pr-10 font-display text-2xl tracking-tight text-[#141413]/40 sm:text-3xl">
                {ex}
                <Sparkles className="h-4 w-4 text-[#FF5B2E]" />
              </span>
            ))}
          </div>
        </div>

        {/* How it works: interactive diagram */}
        <section id="how" className="mx-auto max-w-[1200px] scroll-mt-16 px-5 py-24 sm:px-8 sm:py-32">
          <div data-reveal className="reveal flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div>
              <p className="font-label text-xs uppercase tracking-[0.14em] text-[#141413]/60">How a search works</p>
              <h2 className="mt-4 max-w-2xl font-display text-[clamp(2rem,4.5vw,3.5rem)] font-medium leading-[1.02] tracking-[-0.035em]">
                Six steps you&apos;d do by hand. <span className="text-[#141413]/35">Done in about thirty seconds.</span>
              </h2>
            </div>
            <p className="max-w-sm text-[15px] leading-relaxed text-[#141413]/65">
              Pick a step to see what happens. Every search keeps a report of the queries it ran and what it left out.
            </p>
          </div>

          <div data-reveal className="reveal mt-14 grid gap-px overflow-hidden rounded-2xl border border-[#141413]/10 bg-[#141413]/10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div role="tablist" aria-label="Search steps" className="grid grid-cols-2 gap-px bg-[#141413]/10 sm:grid-cols-3 lg:grid-cols-1">
              {STEPS.map((s, i) => (
                <button
                  key={s.n}
                  role="tab"
                  id={`step-tab-${i}`}
                  aria-selected={step === i}
                  aria-controls="step-panel"
                  onClick={() => setStep(i)}
                  onMouseEnter={() => setStep(i)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
                      e.preventDefault()
                      const next = (i + 1) % STEPS.length
                      setStep(next)
                      document.getElementById(`step-tab-${next}`)?.focus()
                    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
                      e.preventDefault()
                      const prev = (i - 1 + STEPS.length) % STEPS.length
                      setStep(prev)
                      document.getElementById(`step-tab-${prev}`)?.focus()
                    }
                  }}
                  tabIndex={step === i ? 0 : -1}
                  className={`group flex items-center gap-4 px-5 py-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#FF5B2E] lg:py-5 ${
                    step === i ? "bg-[#141413] text-[#F3F1EC]" : "bg-[#F3F1EC] hover:bg-white"
                  }`}
                >
                  <span className={`font-label text-xs ${step === i ? "text-[#FF5B2E]" : "text-[#141413]/45"}`}>{s.n}</span>
                  <span className="font-display text-lg font-medium tracking-tight sm:text-xl">{s.name}</span>
                  <ArrowRight
                    className={`ml-auto hidden h-4 w-4 transition-transform lg:block ${
                      step === i ? "translate-x-0 opacity-100" : "-translate-x-1 opacity-0"
                    }`}
                  />
                </button>
              ))}
            </div>

            <div id="step-panel" role="tabpanel" aria-labelledby={`step-tab-${step}`} className="relative flex min-h-[340px] flex-col bg-white p-7 sm:p-10">
              <div key={step} className="step-swap flex flex-1 flex-col">
                <div className="flex items-baseline justify-between">
                  <span className="font-display text-[clamp(4rem,9vw,7.5rem)] font-medium leading-none tracking-[-0.06em] text-[#141413]/[0.07]">
                    {active.n}
                  </span>
                  <span className="font-label text-xs text-[#141413]/50">
                    {step + 1} / {STEPS.length}
                  </span>
                </div>
                <h3 className="mt-4 font-display text-2xl font-medium tracking-tight sm:text-3xl">{active.title}</h3>
                <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-[#141413]/70">{active.body}</p>
                <p className="mt-auto pt-8 font-label text-xs uppercase tracking-[0.1em] text-[#141413]/55">{active.meta}</p>
              </div>
              <div className="absolute inset-x-0 bottom-0 h-[3px] bg-[#141413]/5">
                <div className="h-full bg-[#FF5B2E] transition-[width] duration-500 ease-out" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
              </div>
            </div>
          </div>
        </section>

        {/* Stats */}
        <section className="border-y border-[#141413]/10">
          <div className="mx-auto grid max-w-[1200px] grid-cols-2 lg:grid-cols-4">
            {STATS.map((s, i) => (
              <div
                key={s.label}
                data-reveal
                className={`reveal px-5 py-10 sm:px-8 sm:py-14 ${i % 2 === 1 ? "border-l border-[#141413]/10" : ""} ${i >= 2 ? "border-t border-[#141413]/10 lg:border-t-0" : ""} ${i === 2 ? "lg:border-l" : ""}`}
                style={{ transitionDelay: `${i * 80}ms` }}
              >
                <p className="font-display text-[clamp(2.5rem,5vw,4rem)] font-medium leading-none tracking-[-0.045em]">
                  {s.value}
                  <span className="text-[#FF5B2E]">{s.unit}</span>
                </p>
                <p className="mt-3 max-w-[16rem] text-sm leading-snug text-[#141413]/60">{s.label}</p>
              </div>
            ))}
          </div>
        </section>

        {/* What you get */}
        <section id="what" className="mx-auto max-w-[1200px] scroll-mt-16 px-5 py-24 sm:px-8 sm:py-32">
          <div className="grid items-center gap-14 lg:grid-cols-2">
            <div data-reveal className="reveal">
              <p className="font-label text-xs uppercase tracking-[0.14em] text-[#141413]/60">What you get</p>
              <h2 className="mt-4 font-display text-[clamp(2rem,4.5vw,3.5rem)] font-medium leading-[1.02] tracking-[-0.035em]">
                A lead you can act on, <span className="text-[#141413]/35">not a row to research.</span>
              </h2>
              <ul className="mt-10 divide-y divide-[#141413]/10 border-y border-[#141413]/10">
                {[
                  ["Contacts that are really on the site", "Emails and phones the AI can't find on the page are dropped."],
                  ["A score you can argue with", "Every number comes with its reasons: type, place, reachability, rating."],
                  ["The first email, already written", "In your name, for your goal, addressed to a person. Opens in Gmail."],
                ].map(([t, d]) => (
                  <li key={t} className="flex gap-4 py-5">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FF5B2E]" />
                    <div>
                      <p className="font-medium">{t}</p>
                      <p className="mt-1 text-[15px] text-[#141413]/65">{d}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* Illustrative lead card */}
            <figure data-reveal className="reveal" style={{ transitionDelay: "120ms" }}>
              <div className="rounded-2xl border border-[#141413]/10 bg-white p-6 shadow-[0_1px_2px_rgba(20,20,19,0.05),0_24px_48px_-24px_rgba(20,20,19,0.25)] sm:p-7">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="font-display text-xl font-medium tracking-tight">Shree Ganesh Sanitaryware</p>
                    <p className="mt-1 text-sm text-[#141413]/55">Bathroom supply store · Karol Bagh, New Delhi</p>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-4xl font-medium leading-none tracking-[-0.04em]">86</p>
                    <p className="mt-1 font-label text-[10px] uppercase tracking-[0.1em] text-[#141413]/50">Score</p>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap gap-1.5">
                  {["Dealer", "In Delhi", "Email + phone"].map((r) => (
                    <span key={r} className="rounded-full bg-[#F3F1EC] px-2.5 py-1 text-xs text-[#141413]/75">
                      {r}
                    </span>
                  ))}
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F3F1EC] px-2.5 py-1 text-xs text-[#141413]/75">
                    <Star className="h-3 w-3 fill-[#FF5B2E] text-[#FF5B2E]" /> 4.6 (212)
                  </span>
                </div>
                <dl className="mt-6 space-y-3 border-t border-[#141413]/10 pt-5 text-sm">
                  <div className="flex items-center gap-3">
                    <dt className="sr-only">Phone</dt>
                    <Phone className="h-4 w-4 text-[#141413]/40" />
                    <dd>+91 98XXX XXX10</dd>
                  </div>
                  <div className="flex items-center gap-3">
                    <dt className="sr-only">Email</dt>
                    <Mail className="h-4 w-4 text-[#141413]/40" />
                    <dd>sales@example.in</dd>
                  </div>
                  <div className="flex items-center gap-3">
                    <dt className="sr-only">Address</dt>
                    <MapPin className="h-4 w-4 text-[#141413]/40" />
                    <dd>Arya Samaj Road, Karol Bagh, New Delhi</dd>
                  </div>
                </dl>
                <div className="mt-6 rounded-xl bg-[#F3F1EC] p-4">
                  <p className="font-label text-[10px] uppercase tracking-[0.1em] text-[#141413]/50">Draft email</p>
                  <p className="mt-2 text-sm leading-relaxed text-[#141413]/80">
                    Hi Rajesh, I came across Shree Ganesh while looking for sanitaryware dealers in Karol Bagh. We make
                    vitreous china basins and…
                  </p>
                </div>
              </div>
              <figcaption className="mt-3 flex items-center gap-1.5 text-xs text-[#141413]/50">
                <ScanSearch className="h-3.5 w-3.5" /> Example layout. The business and contact details are made up.
              </figcaption>
            </figure>
          </div>
        </section>

        {/* Closing CTA */}
        <section className="bg-[#141413] text-[#F3F1EC]">
          <div className="mx-auto max-w-[1200px] px-5 py-24 sm:px-8 sm:py-32">
            <div data-reveal className="reveal">
              <h2 className="max-w-4xl font-display text-[clamp(2.5rem,7vw,6rem)] font-medium leading-[0.95] tracking-[-0.045em]">
                Start with a sentence. <span className="text-[#F3F1EC]/35">Leave with a list.</span>
              </h2>
              <button
                type="button"
                onClick={focusPrompt}
                className="mt-12 inline-flex h-12 items-center gap-2 rounded-full bg-[#FF5B2E] px-6 text-sm font-medium text-[#141413] transition-colors hover:bg-[#F3F1EC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F3F1EC]"
              >
                Write your search
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#F3F1EC]/10 bg-[#141413] text-[#F3F1EC]/60">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-5 py-8 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p className="font-display font-medium text-[#F3F1EC]">Outreach</p>
          <p>Google Maps, the web and AI, working one search at a time.</p>
          <div className="flex gap-5">
            <Link href={signedIn ? "/search" : "/auth/login"} className="hover:text-[#F3F1EC]">
              {signedIn ? "Open app" : "Sign in"}
            </Link>
            <a href="#how" className="hover:text-[#F3F1EC]">
              How it works
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
