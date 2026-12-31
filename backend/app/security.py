"""Authentication: bcrypt passwords, short-lived JWT access tokens, rotating refresh tokens, RBAC."""
import hashlib
import secrets
from datetime import datetime, timedelta, timezone

import bcrypt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_db
from .models import AuditLog, RefreshToken, User

settings = get_settings()


def rate_limit_key(request: Request) -> str:
    """Per signed-in user when a valid access token is present, else per client IP. Behind Vercel/Render every
    request arrives from the proxy, so the real client IP comes from the proxy's forwarding headers."""
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        try:
            sub = jwt.decode(auth_header[7:], settings.jwt_secret, algorithms=[settings.jwt_algorithm]).get("sub")
            if sub:
                return f"user:{sub}"
        except JWTError:
            pass
    return f"ip:{client_ip(request) or get_remote_address(request)}"


limiter = Limiter(key_func=rate_limit_key, default_limits=[settings.rate_limit_default],
                  storage_uri=settings.rate_limit_storage_uri, in_memory_fallback_enabled=True)
bearer = HTTPBearer(auto_error=False)

REFRESH_COOKIE = "ma_refresh"


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode()[:72], bcrypt.gensalt(rounds=12)).decode()


def verify_password(password: str, hashed: str | None) -> bool:
    if not hashed:
        return False
    try:
        return bcrypt.checkpw(password.encode()[:72], hashed.encode())
    except ValueError:
        return False


def create_access_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user.id,
        "role": user.role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.access_token_minutes)).timestamp()),
        "typ": "access",
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def issue_refresh_token(db: Session, user: User) -> str:
    token = secrets.token_urlsafe(48)
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=_hash_token(token),
            expires_at=datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_days),
        )
    )
    return token


def rotate_refresh_token(db: Session, token: str) -> tuple[User, str]:
    """Validates a refresh token, revokes it and issues a new one (rotation limits replay of stolen tokens)."""
    row = db.query(RefreshToken).filter(RefreshToken.token_hash == _hash_token(token)).first()
    now = datetime.now(timezone.utc)
    if not row:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid session")
    if row.revoked_at is not None:
        # Reuse of a revoked token suggests theft: revoke every session of this user.
        db.query(RefreshToken).filter(RefreshToken.user_id == row.user_id, RefreshToken.revoked_at.is_(None)).update(
            {"revoked_at": now}
        )
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session reuse detected; please sign in again")
    expires = row.expires_at if row.expires_at.tzinfo else row.expires_at.replace(tzinfo=timezone.utc)
    if expires < now:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired")
    user = db.get(User, row.user_id)
    if not user or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account unavailable")
    row.revoked_at = now
    new_token = issue_refresh_token(db, user)
    db.commit()
    return user, new_token


def revoke_refresh_token(db: Session, token: str | None) -> None:
    if not token:
        return
    db.query(RefreshToken).filter(RefreshToken.token_hash == _hash_token(token)).update(
        {"revoked_at": datetime.now(timezone.utc)}
    )
    db.commit()


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)
) -> User:
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated", headers={"WWW-Authenticate": "Bearer"})
    try:
        payload = jwt.decode(creds.credentials, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except JWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token invalid or expired", headers={"WWW-Authenticate": "Bearer"})
    if payload.get("typ") != "access":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong token type")
    user = db.get(User, payload.get("sub"))
    if not user or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account unavailable")
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Administrator access required")
    return user


def client_ip(request: Request) -> str | None:
    for header in ("x-vercel-forwarded-for", "x-real-ip", "x-forwarded-for"):
        value = request.headers.get(header)
        if value:
            return value.split(",")[0].strip()[:64]
    return request.client.host if request.client else None


def audit(db: Session, request: Request | None, user_id: str | None, action: str, resource_type: str | None = None,
          resource_id: str | None = None, meta: dict | None = None) -> None:
    """Writes an audit record. Never put medical content in `meta`."""
    db.add(
        AuditLog(
            user_id=user_id,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            ip=client_ip(request) if request else None,
            meta=meta,
        )
    )
