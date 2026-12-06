# Outreach

Find B2B leads by describing what you need in plain language. Outreach searches Google Maps and the web for matching companies, reads their websites for contact details, scores each lead with the reasons shown, and drafts a personalised outreach email.

![Outreach landing page: describe the buyer in one sentence and get the leads](docs/screenshots/landing.png)

> "ceramic toilet sinks in Delhi" → 5 Delhi sanitaryware businesses, each with phone, email, address, Google rating and a score you can see the reasons for, in about 30 seconds.

![Search results: scored leads with the reasons for each score, and the lead details panel with the score breakdown and contacts](docs/screenshots/results.png)

## Features

- **Plain-language search.** Type what you're looking for. You can also open an optional details form (location, industry, company type, your goal, and details about you), and anything you fill in overrides the AI's guesses.
- **Google Maps first.** Businesses come from Google Maps with Google's phone, address, website, category and rating. Businesses without a website still show up. Web search tops up the list when Maps finds too few.
- **AI company picker.** Directories, marketplaces, blogs and companies outside your country are left out, each with a reason.
- **Contact extraction.** Each company's site is read for emails, phones and named contacts (`mailto:`/`tel:` links, schema.org data and the page text), then one AI call per company adds names, job titles, a summary and the address. Emails and phones from the AI are kept only if they appear on the site.
- **Blocked sites still work.** When a site blocks the crawler or doesn't respond, Tavily's saved copy of its pages is used.
- **Lead score you can see the reasons for (0–100).** It combines how well the company matches, its location, whether it can be reached, and Google presence, and shows reasons such as `Manufacturer · In Pune · Email + phone · ★ 4.7 (518 reviews)`.
- **Personalised emails.** Drafts use your name, company, offer and goal, address the contact by name, and open in Gmail.
- **Search report.** Shows your prompt, how the AI read it, the searches it ran, time per step, pages browsed, AI calls made, and what was left out and why.
- **Free-tier friendly.** About 7 AI calls per search, spread across Groq and Gemini models. A model that hits its limit is skipped until it frees up.
- **History and feedback.** Past searches are saved in the sidebar. 👍/👎 ratings are saved as training data for a future learned score.

## How a search works

```
your request + optional details
  │
  ├─ 1. Understand    AI → target, industry, location, 3 search queries
  ├─ 2. Search        Google Maps via Serper (Tavily web search if too few results)
  ├─ 3. Pick          AI keeps up to 5 real, matching companies, with reasons for the rest
  ├─ 4. Read sites    homepage + up to 4 contact/about pages each, in parallel
  │                   (Tavily's copy for blocked sites)
  ├─ 5. Extract       contacts read from the pages + 1 AI call per company, checked against the pages
  └─ 6. Score         match 45 · location 25 · reachable 20 · Google presence 10
```

## Tech stack

| Part | Uses |
|---|---|
| Frontend | Next.js 15, React 19, Tailwind CSS, shadcn/ui |
| Backend | FastAPI, SQLAlchemy, PostgreSQL, JWT auth |
| Search | [Serper](https://serper.dev) (Google Maps), [Tavily](https://tavily.com) (web search and page reading) |
| Crawling | [crawl4ai](https://github.com/unclecode/crawl4ai) (headless Chromium) |
| AI | [litellm](https://github.com/BerriAI/litellm) with Groq and Gemini free-tier models |

## Setup

### Requirements

- Python 3.12 (3.14 is too new for some dependencies)
- Node.js 18.18+ and pnpm
- PostgreSQL
- API keys, all with free tiers:

| Key | Needed for | Get it |
|---|---|---|
| `SERPER_API_KEY` | Google Maps results (main source) | [serper.dev](https://serper.dev) |
| `TAVILY_API_KEY` | Web search and blocked sites | [app.tavily.com](https://app.tavily.com) |
| `GROQ_API_KEY` and/or `GEMINI_API_KEY` | AI steps | [console.groq.com](https://console.groq.com), [aistudio.google.com](https://aistudio.google.com/apikey) |

Without `SERPER_API_KEY` the app still works, using web search only.

### 1. Database

```bash
sudo apt install -y postgresql
sudo service postgresql start
sudo -u postgres psql -c "ALTER USER postgres PASSWORD 'postgres';"
```

Tables are created automatically on the first start.

### 2. Backend

```bash
cd backend
python3.12 -m venv .venv && source .venv/bin/activate   # or: uv venv --python 3.12 .venv
pip install -r requirements.txt
python -m playwright install chromium                   # browser used by the crawler
cp .env.example .env                                    # then fill in your keys
uvicorn app:app --port 8000                             # run from backend/
```

On Linux, if Chromium fails to start, install its system libraries with `sudo .venv/bin/python -m playwright install-deps chromium`.

### 3. Frontend

```bash
cd frontend
pnpm install
echo "NEXT_PUBLIC_API_URL=http://localhost:8000" > .env.local
pnpm dev
```

Open http://localhost:3000, create an account, and search.

## Configuration

All settings live in `backend/.env` (see `backend/.env.example`):

| Variable | Default | Purpose |
|---|---|---|
| `LLM_MODELS` | Groq gpt-oss-120b → Gemini 3.5/3.1 Flash-Lite → Groq Qwen → Groq gpt-oss-20b | AI models to try, in order (litellm names) |
| `DB_HOST` | — | PostgreSQL host |
| `SECRET_KEY` | insecure placeholder | JWT signing key: **set this** |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | 30 | Login session length |
| `TRAINING_DATA_PATH` | `training_data/collected_leads.jsonl` | Where results and feedback are saved |

## Project structure

```
backend/
  app.py           API endpoints and the search pipeline
  services.py      request understanding, search (Maps + web), company picking
  maps.py          Google Maps search via Serper
  contacts.py      website reading and contact extraction
  ranking.py       lead score and reasons
  llm.py           AI calls rotated across free-tier models
  db.py            database models
  schemas.py       request/response models
  data.py, ml.ipynb, lead_scorer.py   earlier synthetic-data scoring model (now only used by /score)
frontend/
  app/             pages: home, process (loading), results, auth
  components/chat/ search form, details form, results, search report, sidebar
  lib/             API URL, search types and helpers
```

## API

| Method | Path | Description |
|---|---|---|
| `POST` | `/signup`, `/signin` | Create an account / log in (returns a JWT) |
| `POST` | `/extract` | Run a search: `{ "query": "...", "details": { "location": "...", ... } }` |
| `GET` | `/chat_history` | Your past searches |
| `GET` | `/query/{id}/responses` | Results of a past search |
| `POST` | `/generate_email` | Draft an outreach email for a company |
| `POST` | `/feedback/{response_id}` | Rate a lead (saved as training data) |
| `GET` | `/health` | Health check |

## Limits

- **Free quotas.** Serper's 2,500 free searches cover about 830 lookups (3 per lookup). After that it's about $1 per 1,000 searches. AI free tiers have per-minute and daily limits; rotating models keeps one busy search from failing, but many searches in a row can still slow down.
- **Not every site can be read.** Sites behind anti-bot protection are read from Tavily's copy, which may not include contact pages.
- **The score uses fixed rules.** The weights are hand-set until there's enough real 👍/👎 feedback to train a model.
- **Respect the sites you crawl** and applicable anti-spam rules when sending outreach email.
