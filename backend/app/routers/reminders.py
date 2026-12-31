import hmac
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..models import Analysis, AuditLog, Document, Reminder, User
from ..security import get_current_user
from ..services.notify import deliver_reminder
from .users import has_consent

router = APIRouter(tags=["reminders"])


class ReminderIn(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    kind: str = Field("custom", pattern="^(follow_up|test|custom)$")
    due_at: datetime
    channels: list[str] = Field(default_factory=lambda: ["email", "push"])
    analysis_id: str | None = None


@router.get("/reminders")
def list_reminders(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Reminder).filter(Reminder.user_id == user.id).order_by(Reminder.due_at).all()
    return [{"id": r.id, "title": r.title, "kind": r.kind, "due_at": r.due_at.isoformat(), "channels": r.channels,
             "sent_at": r.sent_at.isoformat() if r.sent_at else None} for r in rows]


@router.post("/reminders", status_code=201)
def create_reminder(body: ReminderIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not has_consent(db, user.id, "notifications"):
        raise HTTPException(403, "Turn on reminder notifications in Privacy settings first")
    if body.analysis_id:
        a = db.get(Analysis, body.analysis_id)
        if not a or a.user_id != user.id:
            raise HTTPException(404, "Analysis not found")
    due = body.due_at if body.due_at.tzinfo else body.due_at.replace(tzinfo=timezone.utc)
    channels = [c for c in body.channels if c in ("email", "push")] or ["email"]
    r = Reminder(user_id=user.id, kind=body.kind, title=body.title, due_at=due, channels=channels,
                 analysis_id=body.analysis_id)
    db.add(r)
    db.commit()
    return {"id": r.id, "title": r.title, "due_at": r.due_at.isoformat()}


@router.delete("/reminders/{reminder_id}", status_code=204)
def delete_reminder(reminder_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    r = db.get(Reminder, reminder_id)
    if not r or r.user_id != user.id:
        raise HTTPException(404, "Not found")
    db.delete(r)
    db.commit()


def _check_cron(secret: str | None) -> None:
    expected = get_settings().cron_secret
    if not expected or not secret or not hmac.compare_digest(expected, secret):
        raise HTTPException(403, "Forbidden")


@router.post("/internal/cron/send-reminders", include_in_schema=False)
def cron_send(request: Request, x_cron_secret: str | None = Header(None), db: Session = Depends(get_db)):
    """Called every 15 minutes by an external scheduler (GitHub Actions / cron-job.org)."""
    _check_cron(x_cron_secret)
    now = datetime.now(timezone.utc)
    due = db.query(Reminder).filter(Reminder.sent_at.is_(None), Reminder.due_at <= now).limit(200).all()
    results = {"processed": 0, "email_sent": 0, "push_sent": 0}
    for r in due:
        res = deliver_reminder(db, r)
        r.sent_at = now
        results["processed"] += 1
        results["email_sent"] += int(res["email"])
        results["push_sent"] += res["push"]
    db.commit()
    return results


@router.post("/internal/cron/retention", include_in_schema=False)
def cron_retention(x_cron_secret: str | None = Header(None), db: Session = Depends(get_db)):
    """Applies the data-retention policy: old documents and audit logs beyond the retention window are purged."""
    _check_cron(x_cron_secret)
    s = get_settings()
    cutoff = datetime.now(timezone.utc) - timedelta(days=s.data_retention_days)
    docs = db.query(Document).filter(Document.created_at < cutoff).all()
    for d in docs:
        db.delete(d)
    logs = db.query(AuditLog).filter(AuditLog.created_at < cutoff).delete()
    db.commit()
    return {"documents_purged": len(docs), "audit_logs_purged": logs}
