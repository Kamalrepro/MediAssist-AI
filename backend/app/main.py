"""MediAssist AI API — a modular monolith (one deployable, clear module boundaries)."""
import logging
import time
import uuid

import structlog
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from sqlalchemy import text

from .ai import redflags
from .ai.providers import get_provider
from .config import get_settings
from .db import SessionLocal
from .routers import admin, appointments, auth, doctors, documents, reminders, users
from .security import limiter

settings = get_settings()

structlog.configure(processors=[structlog.processors.TimeStamper(fmt="iso"), structlog.processors.add_log_level,
                                structlog.processors.JSONRenderer()])
logging.basicConfig(level=logging.INFO, format="%(message)s")
log = structlog.get_logger("mediassist")

if settings.sentry_dsn:
    import sentry_sdk

    # send_default_pii=False: no request bodies, cookies or user emails leave the server.
    sentry_sdk.init(dsn=settings.sentry_dsn, environment=settings.environment, traces_sample_rate=0.1,
                    send_default_pii=False)

app = FastAPI(
    title="MediAssist AI API",
    version="0.1.0",
    description="Helps people understand prescriptions, plan next steps and find doctors. Not a medical device; "
                "does not diagnose or prescribe.",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_credentials=True,  # needed for the httpOnly refresh cookie
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
    max_age=600,
)


@app.middleware("http")
async def security_and_logging(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
    start = time.perf_counter()
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "geolocation=(), camera=(), microphone=()"
    if not request.url.path.startswith("/api/docs"):
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    if settings.environment != "development":
        response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"
    if request.url.path.startswith(("/api/me", "/api/documents", "/api/analyses", "/api/appointments")):
        response.headers["Cache-Control"] = "no-store"
    # Structured access log without query strings (they may hold coordinates) or bodies.
    log.info("request", id=request_id, method=request.method, path=request.url.path, status=response.status_code,
             ms=round((time.perf_counter() - start) * 1000, 1))
    return response


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    errors = [{"field": ".".join(str(p) for p in e["loc"][1:]), "message": e["msg"]} for e in exc.errors()]
    return JSONResponse({"detail": "Some details are not valid.", "errors": errors}, status_code=422)


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.error("unhandled_error", path=request.url.path, error=exc.__class__.__name__)
    return JSONResponse({"detail": "Something went wrong on our side. Please try again."}, status_code=500)


for r in (auth.router, users.router, documents.router, doctors.router, appointments.router, reminders.router,
          admin.router):
    app.include_router(r, prefix="/api")


_INSTANCE = settings.instance_name or __import__("socket").gethostname()


@app.get("/api/health", tags=["meta"])
def health():
    return {"status": "ok", "instance": _INSTANCE}


@app.get("/api/ready", tags=["meta"])
def ready():
    try:
        with SessionLocal() as db:
            db.execute(text("select 1"))
        return {"status": "ready", "database": "ok"}
    except Exception:
        return JSONResponse({"status": "not_ready", "database": "unreachable"}, status_code=503)


@app.get("/api/config", tags=["meta"])
def public_config():
    """What is switched on, so the UI can say clearly which features are not operational yet."""
    provider = get_provider()
    return {
        "demo_mode": settings.demo_mode,
        "ai": {"configured": provider is not None, "provider": provider.name if provider else "ocr-fallback",
               "model": provider.model if provider else None},
        "doctor_providers": [p.strip() for p in settings.doctor_providers.split(",")]
        + (["google"] if settings.google_places_api_key and "google" not in settings.doctor_providers else []),
        "google_places_enabled": bool(settings.google_places_api_key) and "google" in settings.doctor_providers,
        "google_sign_in": bool(settings.google_client_id),
        "google_client_id": settings.google_client_id,
        "email_enabled": bool(settings.smtp_host),
        "push_enabled": bool(settings.vapid_public_key),
        "vapid_public_key": settings.vapid_public_key,
        "live_booking_integrations": [],
        "symptom_checklist": redflags.SYMPTOM_CHECKLIST,
        "red_flag_rules": {"version": redflags.RULES_VERSION, "status": redflags.RULES_STATUS},
        "max_upload_mb": settings.max_upload_mb,
        "emergency_number": "112",
    }
