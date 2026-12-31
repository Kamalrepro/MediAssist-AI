from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session

from ..db import get_db
from ..doctors import registry
from ..doctors.base import SPECIALTIES, ProviderUnavailable
from ..models import SavedDoctor, User
from ..security import get_current_user, limiter

router = APIRouter(prefix="/doctors", tags=["doctors"])


@router.get("/specialties")
def specialties():
    return SPECIALTIES


@router.get("/search")
@limiter.limit("30/minute")
def search(
    request: Request,
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius_km: float = Query(5, gt=0, le=15),
    specialty: str | None = Query(None, max_length=40),
    q: str | None = Query(None, max_length=80),
    min_rating: float | None = Query(None, ge=0, le=5),
    max_fee: int | None = Query(None, ge=0, le=100000),
    available_only: bool = False,
    verified_only: bool = False,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if specialty and specialty not in SPECIALTIES and specialty != "Any":
        raise HTTPException(422, "Unknown specialty")
    # Location is used for this search only and is not stored.
    return registry.search(db, lat, lon, radius_km, specialty, q, min_rating, max_fee, available_only, verified_only)


def _resolve(db: Session, doctor_id: str):
    provider_name, _, ref = doctor_id.partition(":")
    provider = registry.provider_by_name(db, provider_name)
    if not provider or not ref:
        raise HTTPException(404, "Doctor listing not found")
    try:
        listing = provider.get(ref)
    except ProviderUnavailable as exc:
        raise HTTPException(503, str(exc))
    if not listing:
        raise HTTPException(404, "Doctor listing not found")
    registry.apply_verification(db, [listing])
    return listing


@router.get("/listing/{doctor_id:path}")
def get_doctor(doctor_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _resolve(db, doctor_id).to_dict()


@router.get("/slots/{doctor_id:path}")
def slots(doctor_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Real slots only from a booking-provider integration. None is connected, so this says so honestly."""
    d = _resolve(db, doctor_id)
    return {"live": d.availability.live, "slots": d.availability.slots, "note": d.availability.note,
            "booking_url": d.booking_url, "phone": d.phone}


@router.get("/saved")
def saved(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return [s.snapshot | {"saved_id": s.id} for s in db.query(SavedDoctor).filter(SavedDoctor.user_id == user.id)]


@router.post("/saved/{doctor_id:path}", status_code=201)
def save(doctor_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    d = _resolve(db, doctor_id)
    existing = db.query(SavedDoctor).filter_by(user_id=user.id, provider=d.provider, provider_ref=d.provider_ref).first()
    if existing:
        return existing.snapshot | {"saved_id": existing.id}
    snap = {k: v for k, v in d.to_dict().items() if k not in ("distance_km",)}
    row = SavedDoctor(user_id=user.id, provider=d.provider, provider_ref=d.provider_ref, snapshot=snap)
    db.add(row)
    db.commit()
    return snap | {"saved_id": row.id}


@router.delete("/saved/{saved_id}", status_code=204)
def unsave(saved_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(SavedDoctor, saved_id)
    if not row or row.user_id != user.id:
        raise HTTPException(404, "Not found")
    db.delete(row)
    db.commit()
