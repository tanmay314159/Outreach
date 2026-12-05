"""
Google Maps business search through Serper (https://serper.dev), set SERPER_API_KEY in .env.

Maps listings are the main source of companies: Google already has the business's phone,
address, website, category and rating, which websites often hide or lack.
"""
import os
from typing import Any, Dict, List, Optional
from urllib.parse import quote_plus

import httpx
from dotenv import load_dotenv

load_dotenv()

SERPER_PLACES_URL = "https://google.serper.dev/places"

# Country name -> code for Serper's "gl" parameter.
COUNTRY_TO_GL = {
    "india": "in", "united states": "us", "usa": "us", "united kingdom": "gb", "uk": "gb",
    "united arab emirates": "ae", "uae": "ae", "china": "cn", "germany": "de", "switzerland": "ch",
    "italy": "it", "spain": "es", "france": "fr", "japan": "jp", "singapore": "sg", "australia": "au",
    "canada": "ca", "netherlands": "nl", "turkey": "tr", "bangladesh": "bd", "sri lanka": "lk",
    "nepal": "np", "saudi arabia": "sa",
}


class MapsQuotaError(Exception):
    """Serper refused the request (no credits left or bad key)."""


def maps_enabled() -> bool:
    return bool(os.getenv("SERPER_API_KEY"))


def maps_url(place: Dict[str, Any]) -> str:
    if place.get("cid"):
        return f"https://maps.google.com/?cid={place['cid']}"
    return "https://www.google.com/maps/search/" + quote_plus(f"{place.get('title', '')} {place.get('address', '')}")


async def search_places(query: str, location: str, country: str, page: int = 1) -> List[Dict[str, Any]]:
    """One Google Maps search. Returns Serper's place objects."""
    body: Dict[str, Any] = {"q": query, "hl": "en", "page": page}
    gl = COUNTRY_TO_GL.get((country or "").strip().lower())
    if gl:
        body["gl"] = gl
    if location:
        body["location"] = location
    async with httpx.AsyncClient(timeout=30) as client:
        r = await client.post(
            SERPER_PLACES_URL,
            json=body,
            headers={"X-API-KEY": os.environ["SERPER_API_KEY"], "Content-Type": "application/json"},
        )
        if r.status_code == 400 and "location" in body:
            # Serper only accepts locations from its own list; retry with the place in the query instead.
            body.pop("location")
            body["q"] = f"{query} in {location}" if location.lower() not in query.lower() else query
            r = await client.post(
                SERPER_PLACES_URL,
                json=body,
                headers={"X-API-KEY": os.environ["SERPER_API_KEY"], "Content-Type": "application/json"},
            )
    if r.status_code in (401, 402, 403, 429):
        raise MapsQuotaError(f"Serper refused the request (HTTP {r.status_code}): {r.text[:200]}")
    r.raise_for_status()
    return r.json().get("places", []) or []


def place_summary(place: Dict[str, Any]) -> str:
    parts = []
    category = place.get("category") or place.get("type") or ", ".join(place.get("types") or [])
    if category:
        parts.append(category)
    if place.get("address"):
        parts.append(place["address"])
    if place.get("rating"):
        parts.append(f"rated {place['rating']} on Google ({place.get('ratingCount') or place.get('ratingsCount') or 0} reviews)")
    text = " · ".join(parts)
    if place.get("description"):
        text += f". {place['description']}"
    return text


def place_info(place: Dict[str, Any]) -> Dict[str, Any]:
    """The fields we keep from a Maps listing."""
    return {
        "title": (place.get("title") or "").strip(),
        "address": (place.get("address") or "").strip(),
        "phone": (place.get("phoneNumber") or place.get("phone") or "").strip(),
        "website": (place.get("website") or "").strip(),
        "category": (place.get("category") or place.get("type") or "").strip(),
        "rating": place.get("rating"),
        "rating_count": place.get("ratingCount") or place.get("ratingsCount"),
        "maps_url": maps_url(place),
    }
