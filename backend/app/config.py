"""Application settings, loaded from environment variables (never hard-coded secrets)."""
from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # General
    app_name: str = "MediAssist AI"
    environment: Literal["development", "test", "staging", "production"] = "development"
    # Demo mode: the app refuses real-patient use and shows a synthetic-data banner.
    demo_mode: bool = True
    frontend_origins: str = "http://localhost:3000"  # comma-separated

    # Database
    database_url: str = "postgresql+psycopg://postgres@localhost:5432/mediassist"
    db_pool_size: int = 5
    db_max_overflow: int = 5

    # Auth
    jwt_secret: str = Field("change-me-in-production-please-32b", min_length=32)
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 15
    refresh_token_days: int = 14
    google_client_id: str | None = None  # enables Google sign-in when set

    # Encryption of medical documents at rest (Fernet key, base64 32 bytes)
    document_encryption_key: str | None = None
    max_upload_mb: int = 10
    storage_backend: Literal["database", "local"] = "database"
    local_storage_dir: str = "/tmp/mediassist-docs"

    # AI providers
    ai_provider: Literal["gemini", "claude", "openai", "openai_compatible", "mock"] = "gemini"
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-2.5-flash"
    anthropic_api_key: str | None = None
    claude_model: str = "claude-sonnet-5-6"
    openai_api_key: str | None = None
    openai_model: str = "gpt-4.1-mini"
    # Any OpenAI-compatible endpoint (e.g. a self-hosted open-source model via vLLM/Ollama)
    openai_compatible_base_url: str | None = None
    openai_compatible_model: str | None = None
    ai_timeout_seconds: int = 60
    ocr_enabled: bool = True  # Tesseract OCR text is passed to the LLM alongside the image

    # Medicine references (RAG)
    openfda_base_url: str = "https://api.fda.gov/drug/label.json"
    reference_cache_hours: int = 24 * 7

    # Doctor directories
    doctor_providers: str = "osm"  # comma-separated: osm,google
    overpass_url: str = "https://overpass-api.de/api/interpreter"
    overpass_user_agent: str = "MediAssistAI/0.1 (contact: admin@example.com)"
    doctor_cache_minutes: int = 24 * 60
    google_places_api_key: str | None = None

    # Notifications
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    email_from: str = "MediAssist AI <no-reply@example.com>"
    vapid_public_key: str | None = None
    vapid_private_key: str | None = None
    vapid_subject: str = "mailto:admin@example.com"
    cron_secret: str | None = None  # protects /internal/cron/* endpoints

    # Ops
    rate_limit_default: str = "120/minute"
    # Shared rate-limit storage for several API instances behind a load balancer, e.g. redis://redis:6379/0
    rate_limit_storage_uri: str = "memory://"
    instance_name: str | None = None  # shown in /api/health to check load distribution
    rate_limit_register: str = "20/minute"  # per IP; Indian mobile carriers put many users behind one IP
    rate_limit_login: str = "30/minute"
    rate_limit_upload: str = "20/hour"
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"  # "none" only if frontend and API are on different sites
    sentry_dsn: str | None = None
    data_retention_days: int = 365 * 3  # documents of deleted accounts are purged immediately

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.frontend_origins.split(",") if o.strip()]

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
