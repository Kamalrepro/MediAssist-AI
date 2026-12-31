"""Retrieval of verified medicine references (RAG) with source attribution.

Source: openFDA drug labels (US FDA Structured Product Labeling, public API, no key needed for low volume).
Indian brand names are mapped to the active ingredient first. India-specific labelling (CDSCO) can differ;
the UI says so. Embeddings/vector search are not used at MVP scale: retrieval is by exact ingredient match
against an authoritative index, which is more reliable than semantic search for drug names.
"""
import re
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import CacheEntry

# International non-proprietary name differences between India and the US label database.
INN_TO_US = {
    "paracetamol": "acetaminophen",
    "salbutamol": "albuterol",
    "levosalbutamol": "levalbuterol",
    "glibenclamide": "glyburide",
    "frusemide": "furosemide",
    "adrenaline": "epinephrine",
    "lignocaine": "lidocaine",
    "amoxycillin": "amoxicillin",
    "cotrimoxazole": "sulfamethoxazole and trimethoprim",
    "ranitidine": "ranitidine",
}

SECTIONS = {
    "indications_and_usage": "Uses",
    "warnings_and_cautions": "Warnings",
    "warnings": "Warnings",
    "adverse_reactions": "Side effects",
    "drug_interactions": "Interactions",
    "do_not_use": "Do not use",
    "ask_doctor": "Ask a doctor before use",
    "stop_use": "Stop use and ask a doctor",
    "purpose": "Purpose",
}


def normalise_ingredient(name: str) -> str:
    n = re.sub(r"\b(tab|tablet|cap|capsule|syp|syrup|inj|injection|\d+\s*(mg|ml|mcg|g)|sr|er|xr|ds|forte)\b", "",
               name.lower())
    n = re.sub(r"[^a-z ]", " ", n)
    n = re.sub(r"\s+", " ", n).strip()
    return INN_TO_US.get(n, n)


def _excerpt(text: str, limit: int = 900) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit] + ("…" if len(text) > limit else "")


def fetch_reference(db: Session, ingredient: str) -> dict | None:
    """Returns {"id","title","url","publisher","sections":{label: excerpt}} or None if no label was found."""
    settings = get_settings()
    key = normalise_ingredient(ingredient)
    if not key or len(key) < 3:
        return None
    cache_key = f"openfda:{key}"
    entry = db.get(CacheEntry, cache_key)
    now = datetime.now(timezone.utc)
    if entry:
        fetched = entry.fetched_at if entry.fetched_at.tzinfo else entry.fetched_at.replace(tzinfo=timezone.utc)
        if now - fetched < timedelta(hours=settings.reference_cache_hours):
            return entry.payload or None

    query = f'openfda.generic_name:"{key}"'
    try:
        resp = httpx.get(settings.openfda_base_url, params={"search": query, "limit": 1}, timeout=15)
    except httpx.HTTPError:
        return None  # network failure: no reference, explanation says so
    payload: dict = {}
    if resp.status_code == 200 and resp.json().get("results"):
        label = resp.json()["results"][0]
        set_id = label.get("set_id")
        sections = {}
        for field, title in SECTIONS.items():
            if label.get(field) and title not in sections:
                sections[title] = _excerpt(" ".join(label[field]))
        payload = {
            "id": f"fda-{(set_id or key)[:12]}",
            "title": f"US FDA drug label: {key}",
            "url": f"https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid={set_id}" if set_id
            else f"https://api.fda.gov/drug/label.json?search={query}",
            "publisher": "U.S. Food and Drug Administration (openFDA / DailyMed)",
            "note": "US labelling. Brands and labelling approved by CDSCO in India may differ.",
            "ingredient": key,
            "sections": sections,
        }
    if entry:
        entry.payload, entry.fetched_at = payload, now
    else:
        db.add(CacheEntry(key=cache_key, namespace="drugref", payload=payload, fetched_at=now))
    db.commit()
    return payload or None
