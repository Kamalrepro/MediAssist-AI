from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..models import Consent, User
from ..security import (
    REFRESH_COOKIE,
    audit,
    create_access_token,
    hash_password,
    issue_refresh_token,
    limiter,
    revoke_refresh_token,
    rotate_refresh_token,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])
settings = get_settings()
NOTICE_VERSION = "2026-12-v1"
REQUIRED_CONSENTS = {"terms", "privacy_notice", "health_data_processing"}


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)
    full_name: str | None = Field(None, max_length=120)
    consents: dict[str, bool]

    @field_validator("password")
    @classmethod
    def strong(cls, v: str) -> str:
        if not any(c.isalpha() for c in v) or all(c.isalpha() for c in v):
            raise ValueError("Use at least 10 characters mixing letters with numbers or symbols")
        return v


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class GoogleIn(BaseModel):
    id_token: str
    consents: dict[str, bool] | None = None


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: dict


def user_public(u: User) -> dict:
    return {"id": u.id, "email": u.email, "full_name": u.full_name, "role": u.role, "birth_year": u.birth_year,
            "gender": u.gender, "city": u.city, "preferred_language": u.preferred_language,
            "created_at": u.created_at.isoformat() if u.created_at else None}


def _set_refresh(response: Response, token: str) -> None:
    response.set_cookie(REFRESH_COOKIE, token, httponly=True,
                        secure=settings.environment not in ("development", "test") or settings.cookie_samesite == "none",
                        samesite=settings.cookie_samesite, max_age=settings.refresh_token_days * 86400, path="/api/auth")


def _check_csrf(request: Request) -> None:
    """Cookie-authenticated endpoints require an allowed Origin and a custom header (blocks cross-site forms)."""
    origin = request.headers.get("origin")
    if origin and origin not in settings.origins:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Origin not allowed")
    if request.headers.get("x-requested-with") != "mediassist":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Missing anti-CSRF header")


def _record_consents(db: Session, user: User, consents: dict[str, bool]) -> None:
    for purpose, granted in consents.items():
        if purpose in {"terms", "privacy_notice", "health_data_processing", "ai_processing", "location", "notifications"}:
            db.add(Consent(user_id=user.id, purpose=purpose, granted=bool(granted), notice_version=NOTICE_VERSION))


def _session(db: Session, request: Request, response: Response, user: User, action: str) -> TokenOut:
    user.last_login_at = datetime.now(timezone.utc)
    refresh = issue_refresh_token(db, user)
    audit(db, request, user.id, action)
    db.commit()
    _set_refresh(response, refresh)
    return TokenOut(access_token=create_access_token(user), expires_in=settings.access_token_minutes * 60,
                    user=user_public(user))


@router.post("/register", response_model=TokenOut, status_code=201)
@limiter.limit(lambda: settings.rate_limit_register)
def register(request: Request, response: Response, body: RegisterIn, db: Session = Depends(get_db)):
    missing = [c for c in REQUIRED_CONSENTS if not body.consents.get(c)]
    if missing:
        raise HTTPException(422, f"Consent required: {', '.join(sorted(missing))}")
    email = body.email.lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(409, "An account with this email already exists")
    user = User(email=email, password_hash=hash_password(body.password), full_name=body.full_name)
    db.add(user)
    db.flush()
    _record_consents(db, user, body.consents)
    return _session(db, request, response, user, "auth.register")


@router.post("/login", response_model=TokenOut)
@limiter.limit(lambda: settings.rate_limit_login)
def login(request: Request, response: Response, body: LoginIn, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == body.email.lower()).first()
    if not user or not user.is_active or not verify_password(body.password, user.password_hash):
        audit(db, request, user.id if user else None, "auth.login_failed")
        db.commit()
        raise HTTPException(401, "Incorrect email or password")
    return _session(db, request, response, user, "auth.login")


@router.post("/google", response_model=TokenOut)
@limiter.limit("10/minute")
def google_login(request: Request, response: Response, body: GoogleIn, db: Session = Depends(get_db)):
    if not settings.google_client_id:
        raise HTTPException(501, "Google sign-in is not configured on this server")
    from google.auth.transport import requests as grequests
    from google.oauth2 import id_token

    try:
        info = id_token.verify_oauth2_token(body.id_token, grequests.Request(), settings.google_client_id)
    except ValueError:
        raise HTTPException(401, "Google sign-in could not be verified")
    if not info.get("email_verified"):
        raise HTTPException(401, "Google email is not verified")
    user = db.query(User).filter((User.google_sub == info["sub"]) | (User.email == info["email"].lower())).first()
    if not user:
        consents = body.consents or {}
        if any(not consents.get(c) for c in REQUIRED_CONSENTS):
            raise HTTPException(428, "Consent required before creating an account")
        user = User(email=info["email"].lower(), google_sub=info["sub"], full_name=info.get("name"))
        db.add(user)
        db.flush()
        _record_consents(db, user, consents)
    elif not user.google_sub:
        user.google_sub = info["sub"]
    return _session(db, request, response, user, "auth.google")


def _session_key(request: Request) -> str:
    """Per browser session (hash of the refresh cookie), so many users behind one carrier IP (CGNAT) don't collide."""
    import hashlib

    token = request.cookies.get(REFRESH_COOKIE)
    return "sess:" + hashlib.sha256(token.encode()).hexdigest()[:32] if token else "ip:" + (request.client.host if request.client else "?")


@router.post("/refresh", response_model=TokenOut)
@limiter.limit("20/minute", key_func=_session_key)
@limiter.limit("600/minute")
def refresh(request: Request, response: Response, db: Session = Depends(get_db)):
    _check_csrf(request)
    token = request.cookies.get(REFRESH_COOKIE)
    if not token:
        raise HTTPException(401, "No session")
    user, new_token = rotate_refresh_token(db, token)
    _set_refresh(response, new_token)
    return TokenOut(access_token=create_access_token(user), expires_in=settings.access_token_minutes * 60,
                    user=user_public(user))


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    _check_csrf(request)
    revoke_refresh_token(db, request.cookies.get(REFRESH_COOKIE))
    response.delete_cookie(REFRESH_COOKIE, path="/api/auth")
    return Response(status_code=204)
