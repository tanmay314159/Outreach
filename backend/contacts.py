"""
Reading company websites: find the contact pages, pull out contact details, and describe the company.

For each company:
1. Crawl the homepage and up to MAX_PAGES_PER_SITE of its contact/about pages. If the site
   blocks our crawler, use the copy of those pages that Tavily already has.
2. Collect what can be read without AI: mailto:/tel: links, the schema.org business details many
   sites publish (name, email, phone, address), and emails/phone numbers in the text.
3. Make ONE AI call per company with the trimmed page text, to attach names and job titles and to
   get a summary, company type and address. Emails/phones from the AI are kept only if they appear
   in the page text, so made-up contacts are dropped.
"""
import asyncio
import json
import re
from typing import Any, Dict, List, Optional
from urllib.parse import urljoin, urlparse

from crawl4ai import CrawlerRunConfig

from llm import ask_llm_json, LLMUnavailableError

MAX_PAGES_PER_SITE = 4           # contact/about pages per company, besides the homepage
MAX_TEXT_PER_COMPANY = 14000     # characters of page text sent to the AI per company
MAX_CONTACTS = 10
COMMON_CONTACT_PATHS = ["contact-us", "contact", "about-us"]

# Most useful first: links are ranked by the first keyword they contain.
CONTACT_KEYWORDS = [
    "contact", "reach", "enquiry", "inquiry", "about", "team", "leadership", "management",
    "locations", "office", "dealer", "distributor", "partnership", "support",
]
SOCIAL_MEDIA_DOMAINS = (
    "facebook.com", "instagram.com", "twitter.com", "x.com", "linkedin.com", "youtube.com",
    "tiktok.com", "pinterest.com", "reddit.com", "github.com", "medium.com", "discord.com", "t.me",
    "wa.me", "whatsapp.com",
)

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
JUNK_EMAIL_ENDINGS = (".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".css", ".js")
JUNK_EMAIL_DOMAINS = ("example.com", "domain.com", "yourdomain.com", "email.com", "sentry.io", "wixpress.com", "sentry-next.wixpress.com")
# +country-code numbers, and Indian 10-digit mobiles / 0-prefixed landlines.
PHONE_RES = [
    re.compile(r"\+\d{1,3}[\s\-.]?\(?\d{1,5}\)?(?:[\s\-.]?\d{2,5}){1,3}"),
    re.compile(r"(?<![\d+])(?:0\d{2,4}[\s\-]?\d{6,8}|[6-9]\d{4}[\s\-]?\d{5})(?!\d)"),
]
COUNTRY_CODES = {
    "IN": "India", "US": "United States", "GB": "United Kingdom", "UK": "United Kingdom", "AE": "United Arab Emirates",
    "CN": "China", "DE": "Germany", "CH": "Switzerland", "IT": "Italy", "ES": "Spain", "FR": "France", "JP": "Japan",
    "SG": "Singapore", "AU": "Australia", "CA": "Canada", "NL": "Netherlands", "TR": "Turkey", "BD": "Bangladesh",
    "LK": "Sri Lanka", "NP": "Nepal", "SA": "Saudi Arabia",
}
MAILTO_RE = re.compile(r"""href=["']mailto:([^"'?]+)""", re.IGNORECASE)
TEL_RE = re.compile(r"""href=["']tel:([^"']+)""", re.IGNORECASE)
JSONLD_RE = re.compile(r"""<script[^>]+type=["']application/ld\+json["'][^>]*>(.*?)</script>""", re.IGNORECASE | re.DOTALL)
MD_IMAGE_RE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
MD_LINK_RE = re.compile(r"\[([^\]]*)\]\((?!mailto:|tel:)[^)]*\)")


# ---------- small helpers ----------

def domain_of(url: str) -> str:
    netloc = urlparse(url).netloc.lower()
    return netloc[4:] if netloc.startswith("www.") else netloc


def base_for(url: str, bases: List[str]) -> Optional[str]:
    """Map a page URL (which may have redirected, e.g. to www.) back to the company homepage it belongs to."""
    d = domain_of(url)
    for base in bases:
        b = domain_of(base)
        if d == b or d.endswith("." + b) or b.endswith("." + d):
            return base
    return None


def _digits(s: str) -> str:
    return re.sub(r"\D", "", s or "")


def _clean_email(e: str) -> Optional[str]:
    e = e.strip().strip(".,;:").lower()
    if not EMAIL_RE.fullmatch(e) or e.endswith(JUNK_EMAIL_ENDINGS) or e.split("@")[1] in JUNK_EMAIL_DOMAINS:
        return None
    return e


def _clean_phone(p: str) -> Optional[str]:
    p = re.sub(r"\s+", " ", p.strip().strip(".,;:"))
    return p if 10 <= len(_digits(p)) <= 13 else None


def _rank_link(url: str) -> int:
    path = (urlparse(url).path + urlparse(url).query).lower()
    return next((i for i, k in enumerate(CONTACT_KEYWORDS) if k in path), len(CONTACT_KEYWORDS))


def _is_social(url: str) -> bool:
    d = domain_of(url)
    return any(d == s or d.endswith("." + s) for s in SOCIAL_MEDIA_DOMAINS)


def _page_text(markdown: str) -> str:
    text = MD_IMAGE_RE.sub("", markdown or "")
    text = MD_LINK_RE.sub(r"\1", text)
    text = re.sub(r"[ \t]+", " ", text)
    return re.sub(r"\n\s*\n+", "\n", text).strip()


def _markdown_of(result) -> str:
    md = getattr(result, "markdown", None)
    if md is None:
        return ""
    return getattr(md, "raw_markdown", None) or str(md)


# ---------- reading data without AI ----------

def _walk_jsonld(node: Any, out: Dict[str, Any]) -> None:
    if isinstance(node, list):
        for n in node:
            _walk_jsonld(n, out)
        return
    if not isinstance(node, dict):
        return
    for key in ("email", "telephone"):
        val = node.get(key)
        vals = val if isinstance(val, list) else [val]
        for v in vals:
            if isinstance(v, str) and v.strip():
                out.setdefault(key + "s", []).append(v.replace("mailto:", "").strip())
    types = node.get("@type")
    types = types if isinstance(types, list) else [types]
    if any(isinstance(t, str) and t in ("Organization", "Corporation", "LocalBusiness", "Store", "HomeAndConstructionBusiness") for t in types):
        if isinstance(node.get("name"), str) and not out.get("name"):
            out["name"] = node["name"].strip()
    addr = node.get("address")
    if addr and not out.get("address"):
        if isinstance(addr, list):
            addr = addr[0]
        if isinstance(addr, dict):
            parts = [addr.get(k) for k in ("streetAddress", "addressLocality", "addressRegion", "postalCode")]
            country = addr.get("addressCountry")
            if isinstance(country, dict):
                country = country.get("name")
            if isinstance(country, str) and country.strip().upper() in COUNTRY_CODES:
                country = COUNTRY_CODES[country.strip().upper()]
            parts.append(country)
            out["address"] = ", ".join(str(p).strip() for p in parts if p)
            out["city"] = str(addr.get("addressLocality") or "").strip()
            out["country"] = str(country or "").strip()
        elif isinstance(addr, str):
            out["address"] = addr.strip()
    for v in node.values():
        if isinstance(v, (dict, list)):
            _walk_jsonld(v, out)


def read_without_ai(pages: List[Dict[str, str]]) -> Dict[str, Any]:
    """Emails, phones and schema.org details found directly in the pages."""
    emails: List[str] = []
    phones: List[str] = []
    jsonld: Dict[str, Any] = {}
    for page in pages:
        html, text = page.get("html", ""), page.get("text", "")
        for block in JSONLD_RE.findall(html):
            try:
                _walk_jsonld(json.loads(block.strip()), jsonld)
            except (json.JSONDecodeError, ValueError):
                continue
        found_emails = MAILTO_RE.findall(html) + jsonld.get("emails", []) + EMAIL_RE.findall(text)
        found_phones = TEL_RE.findall(html) + jsonld.get("telephones", [])
        for rx in PHONE_RES:
            found_phones += rx.findall(text)
        for e in found_emails:
            e = _clean_email(e)
            if e and e not in emails:
                emails.append(e)
        for p in found_phones:
            p = _clean_phone(p)
            if p and _digits(p)[-10:] not in {_digits(x)[-10:] for x in phones}:
                phones.append(p)
    return {
        "emails": emails[:15],
        "phones": phones[:10],
        "name": jsonld.get("name", ""),
        "address": jsonld.get("address", ""),
        "city": jsonld.get("city", ""),
        "country": jsonld.get("country", ""),
    }


# ---------- crawling ----------

HOMEPAGE_TIMEOUT_MS = 20000
PAGE_TIMEOUT_MS = 15000
MAX_OPEN_PAGES = 8  # browser pages open at once, across all sites


async def _fetch(crawler, url: str, timeout_ms: int, sem: asyncio.Semaphore):
    """Crawl one page. Returns (result, None) on success or (None, error message)."""
    async with sem:
        try:
            result = await crawler.arun(url, config=CrawlerRunConfig(page_timeout=timeout_ms))
        except Exception as e:
            return None, str(e)[:200]
    status = getattr(result, "status_code", None)
    if result.success and (status is None or status < 400):
        return result, None
    message = getattr(result, "error_message", "") or f"HTTP {status}"
    if "Timeout" in message:
        message = f"site did not respond within {timeout_ms // 1000}s"
    return None, message.split("\n")[0][:200]


async def _tavily_pages(tavily, homepage: str) -> List[Dict[str, str]]:
    """A site's homepage and contact pages from Tavily's copy, for sites we couldn't read ourselves."""
    urls = [homepage] + [urljoin(homepage, p) for p in COMMON_CONTACT_PATHS]
    try:
        res = await tavily.extract(urls=urls, extract_depth="basic")
    except Exception as e:
        print(f"Tavily extract failed for {homepage}: {e}")
        return []
    return [
        {"url": r.get("url", ""), "html": "", "text": _page_text(r.get("raw_content") or "")}
        for r in res.get("results", [])
        if r.get("raw_content")
    ]


async def _read_site(crawler, tavily, homepage: str, sem: asyncio.Semaphore) -> Dict[str, Any]:
    site: Dict[str, Any] = {"pages": [], "socials": [], "source": "none", "error": ""}

    home, error = await _fetch(crawler, homepage, HOMEPAGE_TIMEOUT_MS, sem)
    if home is not None:
        site["source"] = "site"
        site["pages"].append({"url": home.url, "html": home.html or "", "text": _page_text(_markdown_of(home))})
        internal = [urljoin(home.url, l.get("href", "")).split("#")[0] for l in home.links.get("internal", [])]
        external = [l.get("href", "") for l in home.links.get("external", [])]
        site["socials"] = list(dict.fromkeys(h for h in external if h and _is_social(h)))[:8]
        ranked = sorted(
            {u for u in internal if u.rstrip("/") != home.url.rstrip("/") and _rank_link(u) < len(CONTACT_KEYWORDS)},
            key=lambda u: (_rank_link(u), len(u)),
        )
        if not any(_rank_link(u) == 0 for u in ranked):
            # No link with "contact" in it: try the usual addresses too.
            ranked = [urljoin(homepage, p) for p in COMMON_CONTACT_PATHS[:2]] + ranked
        contact_urls = list(dict.fromkeys(ranked))[:MAX_PAGES_PER_SITE]
        for result, _ in await asyncio.gather(*(_fetch(crawler, u, PAGE_TIMEOUT_MS, sem) for u in contact_urls)):
            if result is not None:
                site["pages"].append({"url": result.url, "html": result.html or "", "text": _page_text(_markdown_of(result))})
    else:
        site["error"] = error or ""

    # Couldn't read the site, or it shows no email/phone (often rendered by scripts or forms): try Tavily's copy.
    found = read_without_ai(site["pages"])
    if tavily is not None and not (found["emails"] or found["phones"]):
        extra = await _tavily_pages(tavily, homepage)
        if extra:
            known = {p["url"].rstrip("/") for p in site["pages"]}
            site["pages"] += [p for p in extra if p["url"].rstrip("/") not in known]
            if site["source"] == "none":
                site["source"] = "tavily"
    return site


async def read_websites(crawler, tavily, homepages: List[str]) -> Dict[str, Dict[str, Any]]:
    """
    Read each company's homepage and contact pages, all sites in parallel.
    Returns {homepage: {"pages": [{url, html, text}], "socials": [...], "source": "site"|"tavily"|"none", "error": str}}.
    """
    sem = asyncio.Semaphore(MAX_OPEN_PAGES)
    sites = await asyncio.gather(*(_read_site(crawler, tavily, h, sem) for h in homepages))
    return dict(zip(homepages, sites))


# ---------- extracting with AI ----------

def _text_for_ai(pages: List[Dict[str, str]]) -> str:
    """Trimmed page text: the top and bottom (footer) of the homepage, then the contact pages."""
    chunks = []
    for i, page in enumerate(pages):
        text = page["text"]
        if i == 0 and len(text) > 4000:
            text = text[:1500] + "\n...\n" + text[-2500:]
        chunks.append(f"=== PAGE: {page['url']} ===\n{text[:5000]}")
    return "\n\n".join(chunks)[:MAX_TEXT_PER_COMPANY]


def _verified(contacts: List[Dict[str, Any]], all_text: str) -> List[Dict[str, Any]]:
    """Keep only emails/phones that really appear in the pages."""
    text_lower = all_text.lower()
    text_digits = _digits(all_text)
    out = []
    for c in contacts:
        if not isinstance(c, dict):
            continue
        email = _clean_email(c.get("email") or "") if c.get("email") else None
        if email and email not in text_lower:
            email = None
        phone = _clean_phone(c.get("phone") or "") if c.get("phone") else None
        if phone and _digits(phone)[-8:] not in text_digits:
            phone = None
        if not email and not phone:
            continue
        out.append({
            "name": (c.get("name") or None) and str(c["name"]).strip()[:100],
            "designation": (c.get("designation") or None) and str(c["designation"]).strip()[:100],
            "email": email,
            "phone": phone,
        })
    return out


def _merge_contacts(ai_contacts: List[Dict[str, Any]], emails: List[str], phones: List[str]) -> List[Dict[str, Any]]:
    """AI contacts first, then any email/phone found directly that the AI left out."""
    merged = list(ai_contacts)
    seen_emails = {c["email"] for c in merged if c.get("email")}
    seen_phones = {_digits(c["phone"])[-10:] for c in merged if c.get("phone")}
    for e in emails:
        if e not in seen_emails:
            merged.append({"name": None, "designation": None, "email": e, "phone": None})
            seen_emails.add(e)
    for p in phones:
        if _digits(p)[-10:] not in seen_phones:
            merged.append({"name": None, "designation": None, "email": None, "phone": p})
            seen_phones.add(_digits(p)[-10:])
    return merged[:MAX_CONTACTS]


async def extract_company(homepage: str, site: Dict[str, Any], snippet: str, request: str = "") -> Dict[str, Any]:
    """Contacts, summary, type, address and fit with the request for one company (one AI call)."""
    pages = site["pages"]
    found = read_without_ai(pages)
    info = {
        "company_name": found["name"],
        "summary": snippet,
        "company_type": "",
        "address": found["address"],
        "city": found["city"],
        "country": found["country"],
        "contacts": _merge_contacts([], found["emails"], found["phones"]),
        "pages_read": len(pages),
        "pages_with_contacts": sum(1 for p in pages if any(read_without_ai([p])[k] for k in ("emails", "phones"))),
        "source": site["source"],
        "ai_ok": False,
        "site_relevance": None,
    }
    if not pages:
        return info

    all_text = "\n".join(p["text"] for p in pages) + "\n" + "\n".join(found["emails"] + found["phones"])
    prompt = f"""Below is text from the website of a company ({homepage}).

Extract the following and respond ONLY with JSON in exactly this format:
{{
  "company_name": "the company's name",
  "summary": "1-2 sentences on what the company does and sells, from the text",
  "company_type": "one of: manufacturer, supplier, distributor, dealer, retailer, service provider, other",
  "address": "full address of the head office or main location if stated, else empty string",
  "city": "city where the company is based, from the address or the text, else empty string",
  "country": "country where the company is based, from the address or the text, else empty string",
  "contacts": [{{"name": null, "designation": null, "email": null, "phone": null}}],
  "relevance": 0
}}

"relevance" is 0-100: judged from the website, how well this company offers what the user is looking for.
The user is looking for: {request or "(not given)"}

Rules for contacts:
- Only use details that appear in the text. Never invent or guess an email or phone number.
- Include named people (with their job title) and general contacts such as sales@ or info@ (designation like "Sales" or "General enquiries", name null).
- Each contact needs an email or a phone. Put the most useful first: named decision makers, then sales, then general. At most {MAX_CONTACTS}.

Emails and phone numbers found in the pages automatically (may include noise): {", ".join(found["emails"] + found["phones"]) or "none"}

WEBSITE TEXT:
{_text_for_ai(pages)}"""
    try:
        data = await ask_llm_json(prompt)
    except LLMUnavailableError as e:
        print(f"AI extraction skipped for {homepage}: {e}")
        return info
    if not isinstance(data, dict):
        return info

    ai_contacts = _verified(data.get("contacts") or [], all_text)
    info.update({
        "company_name": str(data.get("company_name") or info["company_name"] or "").strip()[:120],
        "summary": str(data.get("summary") or "").strip() or snippet,
        "company_type": str(data.get("company_type") or "").strip()[:40],
        "address": info["address"] or str(data.get("address") or "").strip()[:300],
        "city": info["city"] or str(data.get("city") or "").strip()[:80],
        "country": info["country"] or str(data.get("country") or "").strip()[:80],
        "contacts": _merge_contacts(ai_contacts, found["emails"], found["phones"]),
        "ai_ok": True,
    })
    try:
        info["site_relevance"] = max(0, min(100, int(float(data.get("relevance")))))
    except (TypeError, ValueError):
        pass
    return info


async def extract_companies(
    sites: Dict[str, Dict[str, Any]], snippets: Dict[str, str], request: str = "", concurrency: int = 3
) -> Dict[str, Dict[str, Any]]:
    sem = asyncio.Semaphore(concurrency)

    async def one(home: str):
        async with sem:
            return home, await extract_company(home, sites[home], snippets.get(home, ""), request)

    return dict(await asyncio.gather(*(one(h) for h in sites)))
