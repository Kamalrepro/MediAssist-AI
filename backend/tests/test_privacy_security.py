import httpx
import respx
from sqlalchemy import text

from app.db import SessionLocal
from app.models import AuditLog, Document, User

from .conftest import FakeProvider, auth, good_extraction, prescription_image, use_provider
from .test_uploads import upload


def test_security_headers(client):
    r = client.get("/api/health")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert "default-src 'none'" in r.headers["content-security-policy"]
    assert r.headers["x-request-id"]


def test_cors_allows_only_configured_origin(client):
    ok = client.options("/api/health", headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "GET"})
    bad = client.options("/api/health", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert "access-control-allow-origin" not in bad.headers


@respx.mock
def test_sql_injection_in_inputs_is_harmless(client, token):
    respx.post("https://overpass-api.de/api/interpreter").mock(return_value=httpx.Response(200, json={"elements": []}))
    r = client.post("/api/auth/login", json={"email": "a@example.com' OR '1'='1", "password": "x"})
    assert r.status_code == 422
    r = client.get("/api/doctors/search", headers=auth(token),
                   params={"lat": 1, "lon": 1, "q": "'; DROP TABLE users; --", "specialty": "Any"})
    with SessionLocal() as db:
        assert db.query(User).count() == 1


def test_xss_payload_stored_as_text(client, token):
    r = client.patch("/api/me", headers=auth(token), json={"full_name": "<script>alert(1)</script>"})
    assert r.json()["full_name"] == "<script>alert(1)</script>"  # stored verbatim; React escapes on render
    assert r.headers["content-type"].startswith("application/json")


def test_consent_management(client, token):
    c = client.get("/api/me/consents", headers=auth(token)).json()
    assert {p["purpose"] for p in c["purposes"]} >= {"ai_processing", "location", "notifications"}
    assert client.post("/api/me/consents", headers=auth(token), json={"purpose": "ai_processing", "granted": False}).json()["ai_processing"] is False
    assert client.post("/api/me/consents", headers=auth(token), json={"purpose": "terms", "granted": False}).status_code == 409
    assert client.post("/api/me/consents", headers=auth(token), json={"purpose": "marketing", "granted": True}).status_code == 422
    history = client.get("/api/me/consents", headers=auth(token)).json()["history"]
    assert history[0]["purpose"] == "ai_processing" and history[0]["granted"] is False


def test_health_profile_is_encrypted_at_rest(client, token):
    client.put("/api/me/health-profile", headers=auth(token), json={"allergies": ["Penicillin"], "conditions": ["Asthma"]})
    with SessionLocal() as db:
        raw = db.execute(text("select health_profile from users")).scalar()
    assert raw and b"Penicillin" not in bytes(raw)
    assert client.get("/api/me", headers=auth(token)).json()["health_profile"]["allergies"] == ["Penicillin"]


def test_export_and_delete_account(client, token):
    use_provider(FakeProvider([good_extraction()]))
    upload(client, token, prescription_image())
    export = client.get("/api/me/export", headers=auth(token)).json()
    assert export["profile"]["email"] == "asha@example.com" and len(export["documents"]) == 1
    assert client.delete("/api/me", headers=auth(token)).status_code == 204
    with SessionLocal() as db:
        assert db.query(User).count() == 0 and db.query(Document).count() == 0
        actions = {a.action for a in db.query(AuditLog)}
    assert {"document.upload", "data.export", "account.delete"} <= actions
    assert client.get("/api/me", headers=auth(token)).status_code == 401


def test_audit_log_has_no_medical_content(client, token):
    use_provider(FakeProvider([good_extraction()]))
    upload(client, token, prescription_image())
    with SessionLocal() as db:
        metas = " ".join(str(a.meta) for a in db.query(AuditLog))
    assert "Paracetamol" not in metas


def test_admin_routes_forbidden_for_patients(client, token):
    for path in ("/api/admin/stats", "/api/admin/audit-logs", "/api/admin/red-flag-rules"):
        assert client.get(path, headers=auth(token)).status_code == 403


def test_public_config_reports_unconfigured_features(client):
    cfg = client.get("/api/config").json()
    assert cfg["demo_mode"] is True
    assert cfg["ai"]["configured"] is False and cfg["ai"]["provider"] == "ocr-fallback"
    assert cfg["live_booking_integrations"] == []
    assert cfg["emergency_number"] == "112"


def test_rate_limits_are_per_user_not_shared_behind_a_proxy(client):
    from .conftest import register
    a, b = register(client, "one@example.com"), register(client, "two@example.com")
    # 30/minute on search: user A exhausts theirs; user B (same proxy IP) is unaffected.
    import respx, httpx
    with respx.mock:
        respx.post("https://overpass-api.de/api/interpreter").mock(return_value=httpx.Response(200, json={"elements": []}))
        codes_a = [client.get("/api/doctors/search", headers=auth(a), params={"lat": 1, "lon": 1}).status_code for _ in range(32)]
        code_b = client.get("/api/doctors/search", headers=auth(b), params={"lat": 1, "lon": 1}).status_code
    assert 429 in codes_a and code_b == 200
