"""Admin CLI.  python -m app.cli create-admin admin@example.com   |   python -m app.cli gen-keys"""
import base64
import getpass
import os
import secrets
import sys

from cryptography.fernet import Fernet


def gen_keys() -> None:
    print("JWT_SECRET=" + secrets.token_urlsafe(48))
    print("DOCUMENT_ENCRYPTION_KEY=" + Fernet.generate_key().decode())
    print("CRON_SECRET=" + secrets.token_urlsafe(32))
    try:
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import ec

        key = ec.generate_private_key(ec.SECP256R1())
        priv = key.private_numbers().private_value.to_bytes(32, "big")
        pub = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
        print("VAPID_PRIVATE_KEY=" + base64.urlsafe_b64encode(priv).decode().rstrip("="))
        print("VAPID_PUBLIC_KEY=" + base64.urlsafe_b64encode(pub).decode().rstrip("="))
    except Exception as exc:  # pragma: no cover
        print(f"# VAPID generation skipped: {exc}")


def create_admin(email: str) -> None:
    from .db import SessionLocal
    from .models import Consent, User
    from .routers.auth import NOTICE_VERSION
    from .security import hash_password

    password = os.getenv("ADMIN_PASSWORD") or getpass.getpass("Admin password (min 10 chars): ")
    if len(password) < 10:
        sys.exit("Password too short")
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == email.lower()).first()
        if user:
            user.role = "admin"
        else:
            user = User(email=email.lower(), password_hash=hash_password(password), role="admin", full_name="Administrator")
            db.add(user)
            db.flush()
            for p in ("terms", "privacy_notice", "health_data_processing"):
                db.add(Consent(user_id=user.id, purpose=p, granted=True, notice_version=NOTICE_VERSION))
        db.commit()
    print(f"Admin ready: {email}")


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "gen-keys":
        gen_keys()
    elif len(sys.argv) >= 3 and sys.argv[1] == "create-admin":
        create_admin(sys.argv[2])
    else:
        print(__doc__)
