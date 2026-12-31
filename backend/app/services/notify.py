"""Email (SMTP, e.g. Brevo/Resend/Gmail SMTP free tiers) and browser push (Web Push/VAPID). Both optional:
when unconfigured, reminders still appear in the dashboard and the send attempt is reported as skipped."""
import json
import logging
import smtplib
from email.message import EmailMessage

from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import PushSubscription, Reminder, User

log = logging.getLogger("mediassist.notify")


def send_email(to: str, subject: str, body: str) -> bool:
    s = get_settings()
    if not s.smtp_host:
        return False
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = s.email_from, to, subject
    msg.set_content(body)
    try:
        with smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=20) as server:
            server.starttls()
            if s.smtp_user:
                server.login(s.smtp_user, s.smtp_password or "")
            server.send_message(msg)
        return True
    except (smtplib.SMTPException, OSError) as exc:
        log.warning("email send failed: %s", exc.__class__.__name__)
        return False


def send_push(db: Session, user_id: str, title: str, body: str, url: str = "/dashboard") -> int:
    s = get_settings()
    if not (s.vapid_private_key and s.vapid_public_key):
        return 0
    from pywebpush import WebPushException, webpush

    sent = 0
    for sub in db.query(PushSubscription).filter(PushSubscription.user_id == user_id).all():
        try:
            webpush(
                subscription_info={"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}},
                data=json.dumps({"title": title, "body": body, "url": url}),
                vapid_private_key=s.vapid_private_key,
                vapid_claims={"sub": s.vapid_subject},
            )
            sent += 1
        except WebPushException as exc:
            if exc.response is not None and exc.response.status_code in (404, 410):
                db.delete(sub)  # subscription expired
    db.commit()
    return sent


def deliver_reminder(db: Session, reminder: Reminder) -> dict:
    user = db.get(User, reminder.user_id)
    result = {"email": False, "push": 0}
    if not user:
        return result
    # Notifications never contain medical details beyond the reminder title the user saw and accepted.
    if "email" in (reminder.channels or []):
        result["email"] = send_email(user.email, f"Reminder: {reminder.title}",
                                     f"Hello,\n\nThis is your MediAssist AI reminder: {reminder.title}.\n\n"
                                     "Open the app to see details.\n\nYou can turn reminders off in Settings.")
    if "push" in (reminder.channels or []):
        result["push"] = send_push(db, user.id, "MediAssist reminder", reminder.title)
    return result
