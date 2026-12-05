import os
import asyncio
import json
from typing import Any, List, Dict, Optional
from urllib.parse import urlparse, urlunparse
from dotenv import load_dotenv
from tavily import AsyncTavilyClient
from crawl4ai import AsyncWebCrawler

from llm import ask_llm_json
from maps import maps_enabled, search_places, place_info, place_summary

load_dotenv()

crawler = AsyncWebCrawler()

tavily = AsyncTavilyClient(api_key=os.getenv("TAVILY_API_KEY"))

# Aggregators / directories we never want as "company" results.
EXCLUDED_DOMAINS = [
    "crunchbase.com", "linkedin.com", "justdial.com", "indiamart.com", "tradeindia.com",
    "zaubacorp.com", "tofler.in", "glassdoor.com", "glassdoor.co.in", "ambitionbox.com",
    "naukri.com", "indeed.com", "wikipedia.org", "facebook.com", "instagram.com",
    "twitter.com", "x.com", "youtube.com", "quora.com", "reddit.com", "medium.com",
    "zoominfo.com", "clutch.co", "goodfirms.co", "sulekha.com", "exportersindia.com",
    "alibaba.com", "yellowpages.com", "g2.com",
]

MAX_COMPANIES = 5


def _details_block(details: Dict[str, str]) -> str:
    labels = {
        "location": "Location", "industry": "Industry", "company_type": "Type of company",
        "outreach_goal": "Outreach goal",
    }
    lines = [f"- {labels[k]}: {v}" for k, v in details.items() if k in labels]
    return "\n".join(lines)


async def understand_user_query(user_query: str, details: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
    """
    Uses the LLM to understand the user's search intent. Fields the user filled in the
    details form take priority over anything inferred from the free-text query.
    Returns target_audience, industry, location, country, company_type, key_requirements
    and search_queries (2-3 plain-keyword web searches).
    """
    details = details or {}
    details_text = _details_block(details)
    prompt = f"""You are an intelligent business search assistant. Our platform helps businesses connect by providing contact information of relevant companies.

Analyze the user's request and extract structured information.

User request: "{user_query}"
""" + (f"""
The user also filled in these fields. They are authoritative: use them exactly and let them override anything you would infer.
{details_text}
""" if details_text else "") + """
Your task:
1. Identify WHO the user is trying to find (target companies/businesses)
2. Determine the INDUSTRY or sector
3. Extract the LOCATION (default to India if none is given) and the COUNTRY it is in
4. Identify the TYPE of company wanted (manufacturer, supplier, distributor, dealer, service provider, ...) if it can be told
5. Identify KEY REQUIREMENTS or characteristics they're looking for
6. Write 3 DIFFERENT web search queries that would find the official websites of such companies.
   Use plain keywords only (no search operators like "-site" or "site:"). Every query must include the location.
   Vary the wording (e.g. manufacturer / supplier / dealer, product synonyms) to cover different companies.

Respond ONLY with a JSON object in this exact format:
{
    "target_audience": "brief description of companies being searched for",
    "industry": "industry/sector name",
    "location": "geographic location, as specific as the user gave it",
    "country": "the country, as a lowercase English name, e.g. india",
    "company_type": "type of company, or empty string",
    "key_requirements": "specific characteristics or requirements",
    "search_queries": ["query 1", "query 2", "query 3"]
}

Example:
User request: "I need to find pharmaceutical companies in Mumbai"
Response:
{
    "target_audience": "pharmaceutical companies",
    "industry": "pharmaceuticals",
    "location": "Mumbai, India",
    "country": "india",
    "company_type": "manufacturer",
    "key_requirements": "pharmaceutical manufacturing or distribution",
    "search_queries": ["pharmaceutical manufacturing companies in Mumbai", "pharma companies Mumbai official website", "drug manufacturers based in Mumbai Maharashtra"]
}

Now analyze the user's request and respond with JSON only."""

    try:
        understanding = await ask_llm_json(prompt)
        if not isinstance(understanding, dict):
            raise ValueError("expected a JSON object")
    except Exception as e:
        print(f"Error understanding query with the LLM: {e}")
        location = details.get("location") or "India"
        understanding = {
            "target_audience": "businesses",
            "industry": details.get("industry") or "general",
            "location": location,
            "country": "india",
            "company_type": details.get("company_type") or "",
            "key_requirements": user_query,
            "search_queries": [f"{user_query} {details.get('location', '')} official website".strip()],
            "fallback": True,
        }

    # The user's own answers always win over the model's guesses.
    for key in ("location", "industry", "company_type"):
        if details.get(key):
            understanding[key] = details[key]

    queries = understanding.get("search_queries") or understanding.get("optimized_query") or user_query
    if isinstance(queries, str):
        queries = [queries]
    understanding["search_queries"] = [_clean_query(q) for q in queries if isinstance(q, str) and q.strip()][:3] or [_clean_query(user_query)]
    return understanding


def _clean_query(query: str) -> str:
    """Drop search-engine operators (e.g. -linkedin, site:x) Tavily doesn't support; cap length."""
    tokens = [t for t in query.split() if not t.startswith("-") and ":" not in t]
    return " ".join(tokens)[:400] or query[:400]


def _is_excluded(url: str) -> bool:
    domain = urlparse(url).netloc.lower()
    return any(domain == d or domain.endswith("." + d) for d in EXCLUDED_DOMAINS)


async def _tavily_search(query: str, country: Optional[str]) -> List[dict]:
    kwargs = dict(topic="general", search_depth="advanced", max_results=10, exclude_domains=EXCLUDED_DOMAINS)
    try:
        result = await tavily.search(query, country=country, **kwargs) if country else await tavily.search(query, **kwargs)
    except Exception as e:
        if not country:
            raise
        # Tavily rejects country names it doesn't know; search without the country boost instead.
        print(f"Tavily search with country={country!r} failed ({e}); retrying without it")
        result = await tavily.search(query, **kwargs)
    return result.get("results", [])


MIN_MAPS_CANDIDATES = 8  # fewer Maps businesses than this: top up with web search results


def _merge_candidate(by_key: Dict[str, dict], key: str, qi: int, fields: dict) -> None:
    current = by_key.get(key)
    if current is None:
        by_key[key] = {**fields, "queries": {qi}}
        return
    current["queries"].add(qi)
    # Keep Maps data when the same business also comes from the web, and the better rank.
    if fields.get("maps") and not current.get("maps"):
        current["maps"] = fields["maps"]
    current["score"] = max(current["score"], fields["score"])


async def find_candidates(understanding: Dict[str, Any]) -> tuple[List[dict], Dict[str, Any]]:
    """
    Google Maps businesses first (when SERPER_API_KEY is set), topped up with web search results.
    Returns (candidates best-first, info) where info has maps_results, web_results and maps_error.
    Each candidate has: homepage (its id: website homepage, or Google Maps link if it has no
    website), site (website homepage or None), url, title, content, score, hits, maps (or None).
    """
    queries = understanding["search_queries"]
    country = (understanding.get("country") or "").strip().lower() or None
    location = (understanding.get("location") or "").strip()
    info: Dict[str, Any] = {"maps_results": 0, "web_results": 0, "maps_error": ""}
    by_key: Dict[str, dict] = {}

    # 1. Google Maps
    if maps_enabled():
        outcomes = await asyncio.gather(
            *(search_places(q, location, country or "") for q in queries), return_exceptions=True
        )
        for qi, (query, outcome) in enumerate(zip(queries, outcomes)):
            if isinstance(outcome, Exception):
                print(f"Maps search failed for {query!r}: {outcome}")
                info["maps_error"] = str(outcome)[:300]
                continue
            print(f"maps: {query} -> {len(outcome)} places")
            info["maps_results"] += len(outcome)
            for pos, place in enumerate(outcome):
                p = place_info(place)
                if not p["title"]:
                    continue
                website = p["website"] if p["website"] and not _is_excluded(p["website"]) else ""
                site = normalize_to_homepage(website) if website else None
                _merge_candidate(by_key, site or p["maps_url"], qi, {
                    "homepage": site or p["maps_url"],
                    "site": site,
                    "url": website or p["maps_url"],
                    "title": p["title"],
                    "content": place_summary(place),
                    "score": 2.0 - pos * 0.05,  # Maps results rank ahead of web results
                    "maps": {**p, "website": website, "searched_location": location},
                })

    # 2. Web search, when Maps isn't available or found too few businesses
    if len(by_key) < MIN_MAPS_CANDIDATES:
        outcomes = await asyncio.gather(*(_tavily_search(q, country) for q in queries), return_exceptions=True)
        if not by_key and all(isinstance(o, Exception) for o in outcomes):
            raise outcomes[0]
        for qi, (query, outcome) in enumerate(zip(queries, outcomes)):
            if isinstance(outcome, Exception):
                print(f"Tavily search failed for {query!r}: {outcome}")
                continue
            print(f"search: {query} -> {len(outcome)} results")
            info["web_results"] += len(outcome)
            for item in outcome:
                url = item.get("url", "")
                if not url or _is_excluded(url):
                    continue
                homepage = normalize_to_homepage(url)
                _merge_candidate(by_key, homepage, qi, {
                    "homepage": homepage,
                    "site": homepage,
                    "url": url,
                    "title": (item.get("title") or "").strip(),
                    "content": (item.get("content") or "").strip(),
                    "score": item.get("score") or 0.0,
                    "maps": None,
                })

    for c in by_key.values():
        c["hits"] = len(c.pop("queries"))
    candidates = sorted(by_key.values(), key=lambda c: c["score"], reverse=True)
    return candidates, info


async def select_companies(
    user_query: str, understanding: Dict[str, Any], candidates: List[dict], limit: int = MAX_COMPANIES
) -> tuple[List[dict], Dict[str, str]]:
    """
    Ask the LLM which candidates are official websites of companies that match the request
    (right kind of company, right location). Returns (selected best-first, {homepage: reason} for rejects).
    Falls back to the search engine's order if the LLM fails.
    """
    if not candidates:
        return [], {}
    def describe(i: int, c: dict) -> str:
        if c.get("maps"):
            m = c["maps"]
            return (
                f"[{i}] GOOGLE MAPS LISTING: {c['title'][:150]}\n"
                f"    {c['content'][:300]}\n"
                f"    Website: {m.get('website') or 'none'} · Phone listed: {'yes' if m.get('phone') else 'no'}"
            )
        return f"[{i}] WEB RESULT: {c['url']}\n    Title: {c['title'][:150]}\n    Snippet: {c['content'][:400]}"

    listing = "\n".join(describe(i, c) for i, c in enumerate(candidates))
    prompt = f"""A user is looking for companies to contact.

User request: "{user_query}"
Interpreted as:
- Companies wanted: {understanding.get('target_audience', '')}
- Industry: {understanding.get('industry', '')}
- Type of company: {understanding.get('company_type') or 'any'}
- Location: {understanding.get('location', '')}
- Requirements: {understanding.get('key_requirements', '')}

Below are search results: Google Maps business listings and web results. Decide which ones are a SINGLE COMPANY that the user could contact for this.
Google Maps listings are real businesses at the address shown; a listing without a website is still valid. A web result must be the company's own official website.

Reject a result only if it is:
- a web result that is a directory, marketplace, listing or B2B portal page (even if it describes one company), a market-research or data site, news, a blog, a document host, social media, a job site or a government page
- a company that clearly does not offer what the user wants
- a company based in another COUNTRY that shows no presence in the requested country (no local site, office, plant, showroom or dealers there)

Location: a company based in the requested city/region is the best match. A company based elsewhere in the SAME country is still a valid result: select it and rank it after the local ones. Never reject a company only because it is in another city or state of the same country.
Select up to {limit} results, best match first. If fewer than {limit} results are strong matches, also select the closest reasonable matches so the user has options.

Search results:
{listing}

"relevance" is 0-100: how well the company matches what the user wants (product, type of company, location).
Respond ONLY with JSON in this format, with "selected" ordered from best match to worst:
{{
  "selected": [{{"index": 0, "relevance": 85, "reason": "short reason"}}],
  "rejected": [{{"index": 1, "reason": "short reason"}}]
}}"""
    try:
        verdict = await ask_llm_json(prompt)
        picks = [x for x in verdict.get("selected", []) if 0 <= int(x["index"]) < len(candidates)]
        rejected = {
            candidates[int(x["index"])]["homepage"]: str(x.get("reason", ""))
            for x in verdict.get("rejected", [])
            if 0 <= int(x["index"]) < len(candidates)
        }
    except Exception as e:
        print(f"Error selecting companies with the LLM: {e}; using search order")
        return candidates[:limit], {}

    relevance = {}
    for x in picks:
        try:
            relevance[int(x["index"])] = max(0, min(100, int(float(x.get("relevance", 60)))))
        except (TypeError, ValueError):
            relevance[int(x["index"])] = 60
    selected_idx = [int(x["index"]) for x in picks]
    seen = set()
    selected = []
    for i in selected_idx:
        if i not in seen:
            seen.add(i)
            selected.append({**candidates[i], "relevance": relevance.get(i, 60)})
    for c in selected[limit:]:
        rejected[c["homepage"]] = "Matched, but outside the top results"
    return selected[:limit], rejected


def normalize_to_homepage(url: str) -> str:
    """
    Reduce any URL to its homepage: scheme + netloc with trailing slash.
    Example: https://www.aorn.org/article/x -> https://www.aorn.org/
    """
    try:
        parsed = urlparse(url)
        if not parsed.scheme or not parsed.netloc:
            return url
        return urlunparse((parsed.scheme, parsed.netloc, '/', '', '', ''))
    except Exception:
        return url

