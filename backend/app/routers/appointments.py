"""Appointments. Without a booking-provider API, the user books through the clinic's own channel (website or
phone) and records the appointment here for reminders. Such records are labelled 'not verified by the clinic'."""
from datetime import date, datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Appointment, Reminder, User
from ..security import audit, get_current_user
from .doctors import _resolve
from .users import has_consent

router = APIRouter(prefix="/appointments", tags=["appointments"])
IST = timezone(timedelta(hours=5, minutes=30))


class AppointmentIn(BaseModel):
    doctor_id: str = Field(max_length=150)
    appointment_date: date
    appointment_time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    consult_type: str = Field(pattern="^(in_person|online)$")
    booking_channel: str = Field(pattern="^(external_link|phone)$")
    user_confirms_booked_with_clinic: bool
    notes: str | None = Field(None, max_length=500)
    reminders: bool = True

    @field_validator("appointment_date")
    @classmethod
    def not_past(cls, v: date) -> date:
        if v < date.today():
            raise ValueError("Choose today or a future date")
        if v > date.today() + timedelta(days=365):
            raise ValueError("Choose a date within the next year")
        return v


class RescheduleIn(BaseModel):
    appointment_date: date
    appointment_time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    user_confirms_changed_with_clinic: bool


def _out(a: Appointment) -> dict:
    return {"id": a.id, "doctor": a.doctor_snapshot, "date": a.appointment_date.isoformat(), "time": a.appointment_time,
            "consult_type": a.consult_type, "booking_channel": a.booking_channel,
            "verified_by_provider": a.verified_by_provider, "status": a.status, "notes": a.notes,
            "label": "Confirmed by the booking provider" if a.verified_by_provider
            else "Booked by you directly with the clinic — not verified by MediAssist"}


def _schedule_reminders(db: Session, user: User, a: Appointment) -> None:
    db.query(Reminder).filter(Reminder.appointment_id == a.id, Reminder.sent_at.is_(None)).delete()
    start = datetime.combine(a.appointment_date, time.fromisoformat(a.appointment_time), IST)
    channels = ["email", "push"]
    for delta, label in ((timedelta(days=1), "tomorrow"), (timedelta(hours=2), "in 2 hours")):
        due = start - delta
        if due > datetime.now(timezone.utc):
            db.add(Reminder(user_id=user.id, kind="appointment", appointment_id=a.id, due_at=due, channels=channels,
                            title=f"Appointment {label} with {a.doctor_snapshot.get('name')} at {a.appointment_time}"))


@router.post("", status_code=201)
def create(body: AppointmentIn, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not body.user_confirms_booked_with_clinic:
        raise HTTPException(422, "Book the slot with the clinic first, then record it here.")
    d = _resolve(db, body.doctor_id)
    a = Appointment(user_id=user.id, provider=d.provider, provider_ref=d.provider_ref,
                    doctor_snapshot={"id": d.id, "name": d.name, "address": d.address, "phone": d.phone,
                                     "booking_url": d.booking_url, "kind": d.kind},
                    consult_type=body.consult_type, appointment_date=body.appointment_date,
                    appointment_time=body.appointment_time, booking_channel=body.booking_channel,
                    verified_by_provider=False, notes=body.notes)
    db.add(a)
    db.flush()
    if body.reminders and has_consent(db, user.id, "notifications"):
        _schedule_reminders(db, user, a)
    audit(db, request, user.id, "appointment.create", "appointment", a.id)
    db.commit()
    return _out(a)


@router.get("")
def list_appointments(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Appointment).filter(Appointment.user_id == user.id).order_by(Appointment.appointment_date.desc()).all()
    return [_out(a) for a in rows]


def _own(db: Session, user: User, appt_id: str) -> Appointment:
    a = db.get(Appointment, appt_id)
    if not a or a.user_id != user.id:
        raise HTTPException(404, "Appointment not found")
    return a


@router.patch("/{appt_id}")
def reschedule(appt_id: str, body: RescheduleIn, request: Request, user: User = Depends(get_current_user),
               db: Session = Depends(get_db)):
    a = _own(db, user, appt_id)
    if a.status != "scheduled":
        raise HTTPException(409, "Only scheduled appointments can be changed")
    if not body.user_confirms_changed_with_clinic:
        raise HTTPException(422, "Change the time with the clinic first, then update it here.")
    if body.appointment_date < date.today():
        raise HTTPException(422, "Choose today or a future date")
    a.appointment_date, a.appointment_time = body.appointment_date, body.appointment_time
    if has_consent(db, user.id, "notifications"):
        _schedule_reminders(db, user, a)
    audit(db, request, user.id, "appointment.reschedule", "appointment", a.id)
    db.commit()
    return _out(a)


@router.post("/{appt_id}/cancel")
def cancel(appt_id: str, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    a = _own(db, user, appt_id)
    a.status = "cancelled"
    db.query(Reminder).filter(Reminder.appointment_id == a.id, Reminder.sent_at.is_(None)).delete()
    audit(db, request, user.id, "appointment.cancel", "appointment", a.id)
    db.commit()
    out = _out(a)
    out["reminder"] = "Remember to cancel with the clinic too; MediAssist cannot cancel bookings made outside the app."
    return out
