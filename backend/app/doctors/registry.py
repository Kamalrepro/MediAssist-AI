"""Combines enabled directory providers, applies admin verifications, filters and ranks."""
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import DoctorVerification
from .base import DoctorListing, DoctorProvider, ProviderUnavailable, Registration, haversine_km, rank_score
from .google_places import GooglePlacesProvider
from .osm import OSMProvider


def enabled_providers(db: Session) -> list[DoctorProvider]:
    out: list[DoctorProvider] = []
    for name in [p.strip() for p in get_settings().doctor_providers.split(",") if p.strip()]:
        try:
            if name == "osm":
                out.append(OSMProvider(db))
            elif name == "google":
                out.append(GooglePlacesProvider())
        except ProviderUnavailable:
            continue  # e.g. Google key missing: silently use the rest
    return out


def provider_by_name(db: Session, name: str) -> DoctorProvider | None:
    return next((p for p in enabled_providers(db) if p.name == name), None)


def apply_verification(db: Session, listings: list[DoctorListing]) -> None:
    if not listings:
        return
    refs = {(d.provider, d.provider_ref): d for d in listings}
    rows = db.query(DoctorVerification).filter(DoctorVerification.provider_ref.in_([r for _, r in refs])).all()
    for v in rows:
        d = refs.get((v.provider, v.provider_ref))
        if not d:
            continue
        d.registration = Registration(number=v.registration_number, council=v.council, verified=True,
                                      verified_by=f"MediAssist admin check: {v.evidence_note}",
                                      verified_at=v.verified_at.date().isoformat())
        d.qualifications = v.qualifications or d.qualifications
        if v.consultation_fee_inr:
            d.fee = {"amount": v.consultation_fee_inr, "currency": "INR", "source": "Stated by clinic, recorded at verification"}
        if v.booking_url:
            d.booking_url = v.booking_url


def _dedupe(listings: list[DoctorListing]) -> list[DoctorListing]:
    out: list[DoctorListing] = []
    for d in listings:
        dup = next((o for o in out if o.name.lower() == d.name.lower() and haversine_km(o.lat, o.lon, d.lat, d.lon) < 0.15), None)
        if dup is None:
            out.append(d)
        elif d.rating and not dup.rating:  # keep the richer record
            out[out.index(dup)] = d
    return out


def search(db: Session, lat: float, lon: float, radius_km: float = 5, specialty: str | None = None,
           query: str | None = None, min_rating: float | None = None, max_fee: int | None = None,
           available_only: bool = False, verified_only: bool = False) -> dict:
    listings: list[DoctorListing] = []
    errors: list[str] = []
    providers = enabled_providers(db)
    for p in providers:
        try:
            listings.extend(p.search(lat, lon, radius_km, specialty, query))
        except ProviderUnavailable as exc:
            errors.append(str(exc))
    listings = _dedupe(listings)
    apply_verification(db, listings)

    q = (query or "").lower().strip()
    def keep(d: DoctorListing) -> bool:
        if q and q not in " ".join(filter(None, [d.name, d.facility, d.address])).lower():
            return False
        if specialty and specialty not in ("", "Any"):
            if specialty == "General Physician":
                if d.specialties and specialty not in d.specialties:
                    return False
                if d.kind == "dentist":
                    return False
            elif specialty not in d.specialties:
                return False
        if min_rating is not None and (not d.rating or d.rating.value < min_rating):
            return False
        if max_fee is not None and (not d.fee or d.fee["amount"] > max_fee):
            return False
        if available_only and not d.availability.live:
            return False
        if verified_only and not (d.registration and d.registration.verified):
            return False
        return True

    results = sorted(filter(keep, listings), key=rank_score)
    return {
        "results": [d.to_dict() for d in results[:60]],
        "total": len(results),
        "providers": [p.name for p in providers],
        "errors": errors,
        "notes": [
            "Listings come from third-party directories and are not verified unless marked 'Verified'.",
            "Ratings appear only where a provider with real patient reviews (Google) is enabled.",
            "Live appointment slots are not available from these directories; contact the clinic to book.",
        ],
    }
