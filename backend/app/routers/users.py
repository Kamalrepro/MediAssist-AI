"""Profile, consent management and DPDP data-principal rights (access/export, correction, erasure)."""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..models import (
    Analysis,
    Appointment,
    AuditLog,
    Consent,
    Document,
    PushSubscription,
    Reminder,
    SavedDoctor,
    User,
)
from ..security import REFRESH_COOKIE, audit, get_current_user
from ..services.storage import delete_document_data
from .auth import NOTICE_VERSION, user_public

router = APIRouter(prefix="/me", tags=["profile"])
CONSENT_PURPOSES = {
    "terms": "Terms of use",
    "privacy_notice": "Privacy notice",
    "health_data_processing": "Store and process my health documents",
    "ai_processing": "Send my documents to the configured AI provider for reading and explanation",
    "location": "Use my location to find nearby doctors",
    "notifications": "Send me reminders by email or browser notification",
}


class ProfileIn(BaseModel):
    full_name: str | None = Field(None, max_length=120)
    birth_year: int | None = Field(None, ge=1900, le=2030)
    gender: str | None = Field(None, max_length=30)
    city: str | None = Field(None, max_length=80)
    preferred_language: str | None = Field(None, pattern="^(en|hi|bn)$")


class HealthProfileIn(BaseModel):
    allergies: list[str] = Field(default_factory=list, max_length=30)
    conditions: list[str] = Field(default_factory=list, max_length=30)
    notes: str | None = Field(None, max_length=1000)


class ConsentIn(BaseModel):
    purpose: str
    granted: bool


class PushIn(BaseModel):
    endpoint: str = Field(max_length=2000)
    p256dh: str = Field(max_length=200)
    auth: str = Field(max_length=100)


def latest_consents(db: Session, user_id: str) -> dict[str, bool]:
    rows = db.query(Consent).filter(Consent.user_id == user_id).order_by(Consent.created_at).all()
    state: dict[str, bool] = {}
    for r in rows:
        state[r.purpose] = r.granted
    return state


def has_consent(db: Session, user_id: str, purpose: str) -> bool:
    return latest_consents(db, user_id).get(purpose, False)


@router.get("")
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {**user_public(user), "health_profile": user.health_profile or {}, "consents": latest_consents(db, user.id)}


@router.patch("")
def update_me(body: ProfileIn, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(user, k, v)
    audit(db, request, user.id, "profile.update")
    db.commit()
    return user_public(user)


@router.put("/health-profile")
def update_health(body: HealthProfileIn, request: Request, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    user.health_profile = {"allergies": [a.strip() for a in body.allergies if a.strip()],
                           "conditions": [c.strip() for c in body.conditions if c.strip()], "notes": body.notes}
    audit(db, request, user.id, "health_profile.update")
    db.commit()
    return user.health_profile


@router.get("/consents")
def get_consents(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    state = latest_consents(db, user.id)
    history = db.query(Consent).filter(Consent.user_id == user.id).order_by(Consent.created_at.desc()).limit(50).all()
    return {
        "notice_version": NOTICE_VERSION,
        "purposes": [{"purpose": p, "label": label, "granted": state.get(p, False)} for p, label in CONSENT_PURPOSES.items()],
        "history": [{"purpose": h.purpose, "granted": h.granted, "at": h.created_at.isoformat()} for h in history],
    }


@router.post("/consents")
def set_consent(body: ConsentIn, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if body.purpose not in CONSENT_PURPOSES:
        raise HTTPException(422, "Unknown consent purpose")
    if body.purpose in ("terms", "privacy_notice", "health_data_processing") and not body.granted:
        raise HTTPException(409, "This consent is needed to keep an account. To withdraw it, delete your account.")
    db.add(Consent(user_id=user.id, purpose=body.purpose, granted=body.granted, notice_version=NOTICE_VERSION))
    audit(db, request, user.id, "consent.update", meta={"purpose": body.purpose, "granted": body.granted})
    db.commit()
    return latest_consents(db, user.id)


@router.get("/export")
def export_data(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Right of access: everything we hold about the user, as JSON (document files are listed, not embedded)."""
    docs = db.query(Document).filter(Document.user_id == user.id).all()
    analyses = db.query(Analysis).filter(Analysis.user_id == user.id).all()
    audit(db, request, user.id, "data.export")
    db.commit()
    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "profile": {**user_public(user), "health_profile": user.health_profile},
        "consents": latest_consents(db, user.id),
        "documents": [{"id": d.id, "kind": d.kind, "filename": d.filename, "uploaded_at": d.created_at.isoformat()} for d in docs],
        "analyses": [{"id": a.id, "document_id": a.document_id, "status": a.status, "verified": a.verified,
                      "explanation": a.explanation, "next_steps": a.next_steps} for a in analyses],
        "appointments": [{"id": a.id, "doctor": a.doctor_snapshot.get("name"), "date": a.appointment_date.isoformat(),
                          "time": a.appointment_time, "status": a.status}
                         for a in db.query(Appointment).filter(Appointment.user_id == user.id)],
        "reminders": [{"title": r.title, "due_at": r.due_at.isoformat()} for r in db.query(Reminder).filter(Reminder.user_id == user.id)],
        "saved_doctors": [s.snapshot.get("name") for s in db.query(SavedDoctor).filter(SavedDoctor.user_id == user.id)],
    }


@router.delete("", status_code=204)
def delete_account(request: Request, response: Response, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    """Right to erasure: deletes the account and all medical data immediately. Audit entries keep only ids."""
    for doc in db.query(Document).filter(Document.user_id == user.id):
        delete_document_data(doc)
    audit(db, request, user.id, "account.delete")
    db.delete(user)  # cascades to documents, analyses, consents, appointments, reminders, tokens
    db.commit()
    response.delete_cookie(REFRESH_COOKIE, path="/api/auth")
    return Response(status_code=204)


@router.get("/dashboard")
def dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    today = datetime.now(timezone.utc).date()
    docs = db.query(Document).filter(Document.user_id == user.id).order_by(Document.created_at.desc()).limit(10).all()
    latest = {}
    for a in db.query(Analysis).filter(Analysis.user_id == user.id).order_by(Analysis.created_at).all():
        latest[a.document_id] = a
    appts = db.query(Appointment).filter(Appointment.user_id == user.id).order_by(Appointment.appointment_date).all()
    reminders = (db.query(Reminder).filter(Reminder.user_id == user.id, Reminder.sent_at.is_(None))
                 .order_by(Reminder.due_at).limit(10).all())
    meds = []
    for a in latest.values():
        if a.status == "complete" and a.explanation:
            for card in a.explanation.get("medicines", [])[:10]:
                meds.append({"name": card["extracted"]["name"]["value"], "analysis_id": a.id,
                             "frequency": card["extracted"]["frequency_as_written"]["value"]})
    return {
        "documents": [{"id": d.id, "kind": d.kind, "filename": d.filename, "status": d.status,
                       "uploaded_at": d.created_at.isoformat(),
                       "analysis_id": latest[d.id].id if d.id in latest else None,
                       "urgency": latest[d.id].urgency if d.id in latest else None} for d in docs],
        "medicines": meds[:15],
        "upcoming_appointments": [_appt(a) for a in appts if a.appointment_date >= today and a.status == "scheduled"],
        "past_appointments": [_appt(a) for a in appts if a.appointment_date < today or a.status != "scheduled"][-10:],
        "reminders": [{"id": r.id, "title": r.title, "kind": r.kind, "due_at": r.due_at.isoformat()} for r in reminders],
        "saved_doctors": [s.snapshot | {"saved_id": s.id} for s in db.query(SavedDoctor).filter(SavedDoctor.user_id == user.id)],
        "counts": {"documents": db.query(func.count(Document.id)).filter(Document.user_id == user.id).scalar()},
    }


def _appt(a: Appointment) -> dict:
    return {"id": a.id, "doctor": a.doctor_snapshot, "date": a.appointment_date.isoformat(), "time": a.appointment_time,
            "consult_type": a.consult_type, "status": a.status, "booking_channel": a.booking_channel,
            "verified_by_provider": a.verified_by_provider}


@router.post("/push-subscriptions", status_code=201)
def add_push(body: PushIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not has_consent(db, user.id, "notifications"):
        raise HTTPException(403, "Turn on notification consent first")
    existing = db.query(PushSubscription).filter(PushSubscription.endpoint == body.endpoint).first()
    if existing:
        existing.user_id = user.id
    else:
        db.add(PushSubscription(user_id=user.id, endpoint=body.endpoint, p256dh=body.p256dh, auth=body.auth))
    db.commit()
    return {"ok": True}


@router.get("/audit-log")
def my_audit(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(AuditLog).filter(AuditLog.user_id == user.id).order_by(AuditLog.created_at.desc()).limit(100).all()
    return [{"action": r.action, "resource_type": r.resource_type, "at": r.created_at.isoformat()} for r in rows]
