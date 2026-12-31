from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..ai import redflags
from ..db import get_db
from ..models import Analysis, Appointment, AuditLog, Document, DoctorVerification, User
from ..security import audit, require_admin

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/stats")
def stats(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    count = lambda model: db.query(func.count(model.id)).scalar()  # noqa: E731
    by_status = dict(db.query(Analysis.status, func.count(Analysis.id)).group_by(Analysis.status).all())
    by_urgency = dict(db.query(Analysis.urgency, func.count(Analysis.id)).group_by(Analysis.urgency).all())
    return {"users": count(User), "documents": count(Document), "analyses": count(Analysis),
            "appointments": count(Appointment), "analyses_by_status": by_status,
            "analyses_by_urgency": {str(k): v for k, v in by_urgency.items()}}


@router.get("/audit-logs")
def audit_logs(limit: int = 200, action: str | None = None, admin: User = Depends(require_admin),
               db: Session = Depends(get_db)):
    q = db.query(AuditLog).order_by(AuditLog.created_at.desc())
    if action:
        q = q.filter(AuditLog.action == action)
    return [{"at": r.created_at.isoformat(), "user_id": r.user_id, "action": r.action, "resource_type": r.resource_type,
             "resource_id": r.resource_id, "ip": r.ip, "meta": r.meta} for r in q.limit(min(limit, 1000))]


class VerificationIn(BaseModel):
    doctor_id: str = Field(max_length=150)  # "<provider>:<ref>"
    doctor_name: str = Field(max_length=160)
    registration_number: str = Field(max_length=60)
    council: str = Field(max_length=120)
    qualifications: str | None = Field(None, max_length=200)
    consultation_fee_inr: int | None = Field(None, ge=0, le=100000)
    booking_url: str | None = Field(None, max_length=300, pattern=r"^https://")
    evidence_note: str = Field(min_length=10, max_length=300)


@router.post("/doctor-verifications", status_code=201)
def verify_doctor(body: VerificationIn, request: Request, admin: User = Depends(require_admin),
                  db: Session = Depends(get_db)):
    provider, _, ref = body.doctor_id.partition(":")
    if not ref:
        raise HTTPException(422, "doctor_id must look like 'osm:node/123'")
    row = db.query(DoctorVerification).filter_by(provider=provider, provider_ref=ref).first() or DoctorVerification(
        provider=provider, provider_ref=ref)
    for k, v in body.model_dump(exclude={"doctor_id"}).items():
        setattr(row, k, v)
    row.verified_by = admin.id
    db.add(row)
    audit(db, request, admin.id, "admin.doctor_verify", "doctor", None, {"doctor_id": body.doctor_id})
    db.commit()
    return {"ok": True, "doctor_id": body.doctor_id}


@router.delete("/doctor-verifications/{doctor_id:path}", status_code=204)
def unverify(doctor_id: str, request: Request, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    provider, _, ref = doctor_id.partition(":")
    db.query(DoctorVerification).filter_by(provider=provider, provider_ref=ref).delete()
    audit(db, request, admin.id, "admin.doctor_unverify", meta={"doctor_id": doctor_id})
    db.commit()


@router.get("/red-flag-rules")
def rules(admin: User = Depends(require_admin)):
    return {"version": redflags.RULES_VERSION, "status": redflags.RULES_STATUS,
            "symptom_rules": [r.__dict__ for r in redflags.SYMPTOM_RULES],
            "lab_rules": [r.__dict__ for r in redflags.LAB_RULES],
            "allergy_families": redflags.ALLERGY_FAMILIES}
