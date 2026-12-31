"""Doctor directory abstraction. Every field carries where it came from, so the UI can separate verified
credentials, third-party listing data, patient reviews and real appointment availability."""
import math
from dataclasses import asdict, dataclass, field

SPECIALTIES = [
    "General Physician", "Cardiologist", "Neurologist", "Orthopaedic", "Dermatologist", "Ophthalmologist",
    "Paediatrician", "Gastroenterologist", "Endocrinologist", "Dentist", "Gynaecologist", "ENT Specialist",
    "Psychiatrist", "Pulmonologist", "Urologist", "Nephrologist", "Oncologist", "Other",
]


@dataclass
class Rating:
    value: float
    count: int
    source: str  # e.g. "Google user reviews"
    source_url: str | None = None


@dataclass
class Registration:
    number: str | None
    council: str | None
    verified: bool
    verified_by: str | None = None  # "MediAssist admin check against NMC IMR on 2027-01-05"
    verified_at: str | None = None


@dataclass
class Availability:
    live: bool = False  # True only when a booking provider API returned real slots
    slots: list[str] = field(default_factory=list)
    note: str = "Live availability is not available for this listing. Contact the clinic or use its booking link."


@dataclass
class DoctorListing:
    id: str  # "<provider>:<ref>"
    provider: str
    provider_ref: str
    name: str
    kind: str  # doctor | clinic | hospital | dentist
    specialties: list[str]
    lat: float
    lon: float
    address: str | None = None
    facility: str | None = None
    qualifications: str | None = None
    phone: str | None = None
    website: str | None = None
    booking_url: str | None = None
    map_url: str | None = None
    opening_hours: str | None = None
    fee: dict | None = None  # {"amount": 500, "currency": "INR", "source": "..."}
    rating: Rating | None = None
    registration: Registration | None = None
    availability: Availability = field(default_factory=Availability)
    distance_km: float | None = None
    data_source: str = ""
    data_source_url: str | None = None
    attribution: str | None = None

    def to_dict(self) -> dict:
        return asdict(self)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(math.sqrt(a)), 2)


def rank_score(d: DoctorListing) -> tuple:
    """Order: verified credentials, rating quality (Bayesian, so 5.0 from 2 reviews doesn't beat 4.6 from 900),
    review count, live availability, then distance."""
    verified = 1 if d.registration and d.registration.verified else 0
    if d.rating and d.rating.count:
        prior_mean, prior_n = 3.8, 20
        quality = (d.rating.value * d.rating.count + prior_mean * prior_n) / (d.rating.count + prior_n)
        count = d.rating.count
    else:
        quality, count = 0.0, 0
    return (-verified, -round(quality, 2), -min(count, 1000) // 50, -int(d.availability.live), d.distance_km or 9999)


class DoctorProvider:
    name = "base"

    def search(self, lat: float, lon: float, radius_km: float, specialty: str | None, query: str | None) -> list[DoctorListing]:
        raise NotImplementedError

    def get(self, ref: str) -> DoctorListing | None:
        raise NotImplementedError


class ProviderUnavailable(RuntimeError):
    pass
