"""Google Places API (New) provider: adds ratings and review counts (third-party Google user reviews).

Needs GOOGLE_PLACES_API_KEY and a Google Cloud billing account. Google's terms limit caching of place content,
so results are not cached (only fetched per request). Results must be shown with Google attribution.
"""
import httpx

from ..config import get_settings
from .base import DoctorListing, DoctorProvider, ProviderUnavailable, Rating, haversine_km

FIELDS = ("places.id,places.displayName,places.formattedAddress,places.location,places.rating,"
          "places.userRatingCount,places.nationalPhoneNumber,places.websiteUri,places.googleMapsUri,"
          "places.types,places.regularOpeningHours.weekdayDescriptions")


def _to_listing(p: dict, origin: tuple[float, float] | None, specialty: str | None) -> DoctorListing | None:
    loc = p.get("location") or {}
    if "latitude" not in loc:
        return None
    types = p.get("types") or []
    kind = "hospital" if "hospital" in types else "dentist" if "dentist" in types else "doctor" if "doctor" in types else "clinic"
    rating = None
    if p.get("rating") is not None and p.get("userRatingCount"):
        rating = Rating(value=float(p["rating"]), count=int(p["userRatingCount"]), source="Google user reviews",
                        source_url=p.get("googleMapsUri"))
    hours = (p.get("regularOpeningHours") or {}).get("weekdayDescriptions")
    return DoctorListing(
        id=f"google:{p['id']}", provider="google", provider_ref=p["id"],
        name=(p.get("displayName") or {}).get("text", "Unnamed"), kind=kind,
        specialties=[specialty] if specialty and specialty != "Other" else [],  # matched by Google's text search
        lat=loc["latitude"], lon=loc["longitude"], address=p.get("formattedAddress"),
        phone=p.get("nationalPhoneNumber"), website=p.get("websiteUri"), booking_url=p.get("websiteUri"),
        map_url=p.get("googleMapsUri"), opening_hours="; ".join(hours) if hours else None, rating=rating,
        distance_km=haversine_km(origin[0], origin[1], loc["latitude"], loc["longitude"]) if origin else None,
        data_source="Google Maps listing (third-party, not verified)", data_source_url=p.get("googleMapsUri"),
        attribution="Listing data © Google",
    )


class GooglePlacesProvider(DoctorProvider):
    name = "google"

    def __init__(self):
        self.settings = get_settings()
        if not self.settings.google_places_api_key:
            raise ProviderUnavailable("GOOGLE_PLACES_API_KEY is not set")

    def _headers(self, mask: str) -> dict:
        return {"X-Goog-Api-Key": self.settings.google_places_api_key, "X-Goog-FieldMask": mask}

    def search(self, lat, lon, radius_km, specialty=None, query=None):
        text = " ".join(filter(None, [query, specialty if specialty and specialty != "Other" else "doctor", "near me"]))
        body = {"textQuery": text, "maxResultCount": 20, "languageCode": "en", "regionCode": "IN",
                "locationBias": {"circle": {"center": {"latitude": lat, "longitude": lon},
                                            "radius": min(radius_km, 50) * 1000}}}
        try:
            resp = httpx.post("https://places.googleapis.com/v1/places:searchText", json=body,
                              headers=self._headers(FIELDS), timeout=20)
        except httpx.HTTPError as exc:
            raise ProviderUnavailable("Google Places is unreachable") from exc
        if resp.status_code != 200:
            raise ProviderUnavailable(f"Google Places error (HTTP {resp.status_code})")
        out = [_to_listing(p, (lat, lon), specialty) for p in resp.json().get("places", [])]
        return [d for d in out if d and (d.distance_km or 0) <= radius_km]

    def get(self, ref):
        mask = FIELDS.replace("places.", "")
        try:
            resp = httpx.get(f"https://places.googleapis.com/v1/places/{ref}", headers=self._headers(mask), timeout=20)
        except httpx.HTTPError as exc:
            raise ProviderUnavailable("Google Places is unreachable") from exc
        if resp.status_code != 200:
            return None
        return _to_listing(resp.json(), None, None)
