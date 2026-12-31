import io
import os

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://postgres@localhost:5432/mediassist_test")
os.environ["ENVIRONMENT"] = "test"
os.environ["DEMO_MODE"] = "true"
os.environ["AI_PROVIDER"] = "mock"  # tests inject fake providers explicitly
os.environ["DOCTOR_PROVIDERS"] = "osm"
os.environ["CRON_SECRET"] = "test-cron-secret"
os.environ["FRONTEND_ORIGINS"] = "http://localhost:3000"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image, ImageDraw, ImageFont  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.ai.providers import LLMProvider, ProviderError  # noqa: E402
from app.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.routers.documents import provider_dep  # noqa: E402
from app.security import limiter  # noqa: E402

PASSWORD = "Sample-pass-2026"
ALL_CONSENTS = {"terms": True, "privacy_notice": True, "health_data_processing": True, "ai_processing": True,
                "location": True, "notifications": True}


@pytest.fixture(scope="session", autouse=True)
def schema():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield
    Base.metadata.drop_all(engine)


@pytest.fixture(autouse=True)
def clean_tables():
    yield
    with engine.begin() as conn:
        names = ", ".join(t.name for t in reversed(Base.metadata.sorted_tables))
        conn.execute(text(f"TRUNCATE {names} CASCADE"))
    limiter.reset()
    app.dependency_overrides.clear()


class FakeProvider(LLMProvider):
    """Scriptable stand-in for an LLM. `responses` is a list consumed in order (dict, or an Exception to raise)."""

    name = "fake"
    model = "fake-1"

    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    def generate_json(self, system, user_text, attachments=None):
        self.calls.append({"system": system, "user": user_text, "attachments": attachments})
        if not self.responses:
            raise ProviderError("no scripted response")
        r = self.responses.pop(0)
        if isinstance(r, Exception):
            raise r
        return r


def use_provider(provider):
    app.dependency_overrides[provider_dep] = lambda: provider
    return provider


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def register(client, email="asha@example.com", consents=None):
    r = client.post("/api/auth/register", json={"email": email, "password": PASSWORD, "full_name": "Asha Test",
                                                "consents": consents or ALL_CONSENTS})
    assert r.status_code == 201, r.text
    return r.json()["access_token"]


@pytest.fixture
def token(client):
    return register(client)


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def prescription_image(lines=None, size=(1000, 700), fmt="PNG", exif=False) -> bytes:
    lines = lines or ["Dr. Sample Physician, MBBS", "Reg. No. SAMPLE-0000", "Patient: Test Person   Age: 40",
                      "Rx", "Tab Paracetamol 500 mg  1-0-1  x 5 days", "Tab Pantoprazole 40 mg  OD before breakfast",
                      "Review after 1 week"]
    img = Image.new("RGB", size, "white")
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 30)
    for i, line in enumerate(lines):
        d.text((40, 40 + i * 60), line, fill="black", font=font)
    buf = io.BytesIO()
    if exif:
        ex = Image.Exif()
        ex[0x010F] = "SecretCameraMaker"
        img.save(buf, format="JPEG", exif=ex.tobytes())
    else:
        img.save(buf, format=fmt)
    return buf.getvalue()


def good_extraction(**overrides):
    base = {
        "document_type": "prescription", "handwritten": False,
        "doctor": {"name": {"value": "Dr. Sample Physician", "confidence": 0.95}},
        "medicines": [
            {"name": {"value": "Paracetamol 500 mg", "confidence": 0.95},
             "generic_name": {"value": "paracetamol", "confidence": 0.95},
             "dosage_as_written": {"value": "1-0-1", "confidence": 0.9},
             "frequency_as_written": {"value": "twice daily", "confidence": 0.9},
             "duration_as_written": {"value": "5 days", "confidence": 0.9}},
            {"name": {"value": "Pantoprazole 40 mg", "confidence": 0.92},
             "generic_name": {"value": "pantoprazole", "confidence": 0.9},
             "frequency_as_written": {"value": "OD before breakfast", "confidence": 0.9}},
        ],
        "tests_recommended": ["CBC"],
        "follow_up_as_written": {"value": "Review after 1 week", "confidence": 0.9},
        "overall_confidence": 0.9,
    }
    base.update(overrides)
    return base


def safe_explanation(**overrides):
    base = {
        "summary_simple": "Your doctor has written two medicines.",
        "medicines": [
            {"name": "Paracetamol 500 mg", "purpose_general": "Commonly used for fever and pain.",
             "precautions": ["Avoid other medicines that also contain paracetamol."],
             "common_side_effects": ["Nausea"], "interaction_flags": [], "source_ids": ["fda-SAMPLE"]},
        ],
        "questions_to_ask_doctor": ["How long should I take pantoprazole?"],
        "suggested_urgency": "routine",
    }
    base.update(overrides)
    return base
