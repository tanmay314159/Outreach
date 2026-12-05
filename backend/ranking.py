"""
Lead score (0-100) built from signals that can be checked, with the reasons shown to the user.

  Match       45  how well the company fits the request: judged by the AI from the company's own
                  website when it could be read, otherwise from the search result
  Location    25  address on the website vs. the requested location
  Reachable   20  email, phone, and a named person
  Presence    10  listed on Google Maps (with reviews), or found by more than one search

This replaces the earlier XGBoost score, which was trained on LLM-generated examples. Once enough
real 👍/👎 feedback has been collected, these signals are a good feature set for a learned model.
"""
from typing import Any, Dict, List, Tuple

WEIGHTS = {"match": 45, "location": 25, "reachable": 20, "search": 10}


def _norm(s: str) -> str:
    return " ".join((s or "").lower().replace(",", " ").split())


def _location_score(requested_location: str, requested_country: str, company: Dict[str, Any]) -> Tuple[float, str]:
    parts = [p.strip() for p in (requested_location or "").split(",") if p.strip()]
    req_place = _norm(parts[0]) if parts else ""
    req_country = _norm(requested_country or (parts[-1] if parts else ""))
    company_loc = _norm(" ".join([company.get("address", ""), company.get("city", ""), company.get("country", "")]))
    city = company.get("city") or ""
    country = company.get("country") or ""

    if not company_loc:
        return 0.3, "Location not stated on site"
    only_country_requested = not req_place or req_place == req_country
    if req_place and req_place in company_loc:
        return 1.0, f"In {parts[0]}" if not only_country_requested else f"In {city or parts[0]}"
    if req_country and req_country in company_loc:
        if only_country_requested:
            return 1.0, f"In {city or country or parts[0]}"
        return 0.5, f"In {city or country} (not {parts[0]})"
    return 0.0, f"Based in {city or country or 'another region'}"


def score_company(
    understanding: Dict[str, Any], candidate: Dict[str, Any], company: Dict[str, Any], total_searches: int
) -> Tuple[float, List[str], Dict[str, float]]:
    """Returns (score 0-100, short reasons, points per signal)."""
    reasons: List[str] = []

    relevance = company.get("site_relevance")
    if relevance is None:
        relevance = candidate.get("relevance") or 60
    match = max(0.0, min(100.0, float(relevance))) / 100
    reasons.append("Strong match" if match >= 0.75 else "Partial match" if match >= 0.5 else "Weak match")

    location, loc_reason = _location_score(understanding.get("location", ""), understanding.get("country", ""), company)
    reasons.append(loc_reason)

    contacts = company.get("contacts") or []
    has_email = any(c.get("email") for c in contacts)
    has_phone = any(c.get("phone") for c in contacts)
    has_named = any(c.get("name") for c in contacts)
    reachable = (0.45 if has_email else 0) + (0.35 if has_phone else 0) + (0.2 if has_named else 0)
    if has_email and has_phone:
        reasons.append("Email + phone")
    elif has_email:
        reasons.append("Email only")
    elif has_phone:
        reasons.append("Phone only")
    else:
        reasons.append("No contacts found")
    if has_named:
        reasons.append("Named contact")

    hits = int(candidate.get("hits") or 1)
    search = 0.5
    if company.get("on_maps"):
        search += 0.25
        if (company.get("rating_count") or 0) >= 5:
            search += 0.25
            reasons.append(f"★ {company['rating']} on Google ({company['rating_count']} reviews)")
        else:
            reasons.append("On Google Maps")
    if total_searches > 1 and hits >= 2:
        search = max(search, 1.0) if not company.get("on_maps") else min(1.0, search + 0.25)
        reasons.append(f"Found by {hits} of {total_searches} searches")

    if company.get("company_type"):
        reasons.insert(0, company["company_type"].capitalize())

    breakdown = {
        "match": round(match * WEIGHTS["match"], 1),
        "location": round(location * WEIGHTS["location"], 1),
        "reachable": round(reachable * WEIGHTS["reachable"], 1),
        "search": round(search * WEIGHTS["search"], 1),
    }
    return round(sum(breakdown.values()), 1), reasons, breakdown
