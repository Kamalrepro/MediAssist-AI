"""OpenStreetMap (Overpass API) doctor/clinic/hospital listings. Free, real, community-maintained data.

Usage policy: the public Overpass instance asks apps to stay well under 10,000 queries/day in total and to
identify themselves; results are cached per ~1 km grid cell for 24 h. For higher volume, self-host Overpass or
load a Geofabrik India extract (see docs/SCALING.md).
"""
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import CacheEntry
from .base import DoctorListing, DoctorProvider, ProviderUnavailable, haversine_km

OSM_SPECIALITY = {
    "general": "General Physician", "family_medicine": "General Physician", "internal": "General Physician",
    "cardiology": "Cardiologist", "neurology": "Neurologist", "orthopaedics": "Orthopaedic",
    "orthopedics": "Orthopaedic", "dermatology": "Dermatologist", "ophthalmology": "Ophthalmologist",
    "paediatrics": "Paediatrician", "pediatrics": "Paediatrician", "gastroenterology": "Gastroenterologist",
    "endocrinology": "Endocrinologist", "dentistry": "Dentist", "dental": "Dentist", "gynaecology": "Gynaecologist",
    "gynecology": "Gynaecologist", "obstetrics": "Gynaecologist", "otolaryngology": "ENT Specialist",
    "ent": "ENT Specialist", "psychiatry": "Psychiatrist", "pulmonology": "Pulmonologist", "urology": "Urologist",
    "nephrology": "Nephrologist", "oncology": "Oncologist",
}

KIND = {"doctors": "doctor", "doctor": "doctor", "clinic": "clinic", "centre": "clinic", "hospital": "hospital",
        "dentist": "dentist"}


def _address(tags: dict) -> str | None:
    if tags.get("addr:full"):
        return tags["addr:full"]
    parts = [tags.get(k) for k in ("addr:housenumber", "addr:street", "addr:suburb", "addr:city", "addr:postcode")]
    joined = ", ".join(p for p in parts if p)
    return joined or None


def parse_element(el: dict, origin: tuple[float, float] | None = None) -> DoctorListing | None:
    tags = el.get("tags") or {}
    name = tags.get("name:en") or tags.get("name")
    if not name:
        return None  # unnamed points are not useful to patients
    lat = el.get("lat") or (el.get("center") or {}).get("lat")
    lon = el.get("lon") or (el.get("center") or {}).get("lon")
    if lat is None or lon is None:
        return None
    kind = KIND.get(tags.get("amenity", "")) or KIND.get(tags.get("healthcare", ""), "clinic")
    specs: list[str] = []
    for raw in (tags.get("healthcare:speciality") or "").replace(",", ";").split(";"):
        mapped = OSM_SPECIALITY.get(raw.strip().lower())
        if mapped and mapped not in specs:
            specs.append(mapped)
    if kind == "dentist" and "Dentist" not in specs:
        specs.append("Dentist")
    ref = f"{el['type']}/{el['id']}"
    return DoctorListing(
        id=f"osm:{ref}", provider="osm", provider_ref=ref, name=name, kind=kind, specialties=specs,
        lat=float(lat), lon=float(lon), address=_address(tags),
        facility=tags.get("operator") if kind == "doctor" else None,
        phone=tags.get("contact:phone") or tags.get("phone"),
        website=tags.get("contact:website") or tags.get("website"),
        booking_url=tags.get("contact:website") or tags.get("website"),
        map_url=f"https://www.openstreetmap.org/{ref}",
        opening_hours=tags.get("opening_hours"),
        distance_km=haversine_km(origin[0], origin[1], float(lat), float(lon)) if origin else None,
        data_source="OpenStreetMap (community-maintained listing, not verified)",
        data_source_url=f"https://www.openstreetmap.org/{ref}",
        attribution="© OpenStreetMap contributors, ODbL",
    )


class OSMProvider(DoctorProvider):
    name = "osm"

    def __init__(self, db: Session):
        self.db = db
        self.settings = get_settings()

    def _query(self, ql: str) -> list[dict]:
        try:
            resp = httpx.post(self.settings.overpass_url, data={"data": ql}, timeout=30,
                              headers={"User-Agent": self.settings.overpass_user_agent})
        except httpx.HTTPError as exc:
            raise ProviderUnavailable("OpenStreetMap directory is unreachable") from exc
        if resp.status_code in (429, 504):
            raise ProviderUnavailable("OpenStreetMap directory is busy; please try again in a minute")
        if resp.status_code != 200:
            raise ProviderUnavailable(f"OpenStreetMap directory error (HTTP {resp.status_code})")
        return resp.json().get("elements", [])

    def _cached(self, key: str) -> list[dict] | None:
        entry = self.db.get(CacheEntry, key)
        if not entry:
            return None
        fetched = entry.fetched_at if entry.fetched_at.tzinfo else entry.fetched_at.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) - fetched > timedelta(minutes=self.settings.doctor_cache_minutes):
            return None
        return entry.payload.get("elements", [])

    def _store(self, key: str, elements: list[dict], commit: bool = True) -> None:
        entry = self.db.get(CacheEntry, key)
        now = datetime.now(timezone.utc)
        if entry:
            entry.payload, entry.fetched_at = {"elements": elements}, now
        else:
            self.db.add(CacheEntry(key=key, namespace="osm", payload={"elements": elements}, fetched_at=now))
        if commit:
            self.db.commit()

    def search(self, lat, lon, radius_km, specialty=None, query=None):
        radius_km = max(0.5, min(radius_km, 15))
        cell = f"{round(lat, 2)}:{round(lon, 2)}:{int(radius_km)}"
        key = f"osm:area:{cell}"
        elements = self._cached(key)
        if elements is None:
            r = int(radius_km * 1000)
            ql = (
                f"[out:json][timeout:25];("
                f'nwr(around:{r},{round(lat, 2)},{round(lon, 2)})["amenity"~"^(doctors|clinic|hospital|dentist)$"];'
                f'nwr(around:{r},{round(lat, 2)},{round(lon, 2)})["healthcare"~"^(doctor|clinic|hospital|dentist|centre)$"];'
                f");out center tags 300;"
            )
            elements = self._query(ql)
            for el in elements:  # remember items so profile pages need no extra Overpass call
                if el.get("tags", {}).get("name"):
                    self._store(f"osm:item:{el.get('type')}/{el.get('id')}", [el], commit=False)
            self._store(key, elements)
        seen, out = set(), []
        for el in elements:
            listing = parse_element(el, (lat, lon))
            if not listing or listing.id in seen:
                continue
            seen.add(listing.id)
            if listing.distance_km is not None and listing.distance_km > radius_km:
                continue
            out.append(listing)
        return out

    def get(self, ref):
        if not ref or "/" not in ref:
            return None
        el_type, el_id = ref.split("/", 1)
        if el_type not in ("node", "way", "relation") or not el_id.isdigit():
            return None
        key = f"osm:item:{ref}"
        elements = self._cached(key)
        if elements is None:
            elements = self._query(f"[out:json][timeout:15];{el_type}({el_id});out center tags;")
            self._store(key, elements)
        return parse_element(elements[0]) if elements else None
