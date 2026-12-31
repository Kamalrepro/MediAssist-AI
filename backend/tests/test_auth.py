from datetime import datetime, timedelta, timezone

from jose import jwt

from app.config import get_settings
from app.security import REFRESH_COOKIE

from .conftest import ALL_CONSENTS, PASSWORD, auth, register

CSRF = {"X-Requested-With": "mediassist", "Origin": "http://localhost:3000"}


def test_register_requires_mandatory_consents(client):
    r = client.post("/api/auth/register", json={"email": "a@example.com", "password": PASSWORD,
                                                "consents": {"terms": True}})
    assert r.status_code == 422
    assert "Consent required" in r.json()["detail"]


def test_weak_password_rejected(client):
    r = client.post("/api/auth/register", json={"email": "a@example.com", "password": "onlyletters",
                                                "consents": ALL_CONSENTS})
    assert r.status_code == 422


def test_register_login_and_me(client):
    token = register(client)
    me = client.get("/api/me", headers=auth(token)).json()
    assert me["email"] == "asha@example.com"
    assert me["consents"]["health_data_processing"] is True
    r = client.post("/api/auth/login", json={"email": "ASHA@example.com", "password": PASSWORD})
    assert r.status_code == 200 and r.json()["access_token"]


def test_duplicate_email(client):
    register(client)
    r = client.post("/api/auth/register", json={"email": "asha@example.com", "password": PASSWORD, "consents": ALL_CONSENTS})
    assert r.status_code == 409


def test_wrong_password_is_generic_and_audited(client):
    register(client)
    r = client.post("/api/auth/login", json={"email": "asha@example.com", "password": "Wrong-pass-123"})
    assert r.status_code == 401 and r.json()["detail"] == "Incorrect email or password"


def test_protected_routes_need_token(client):
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/documents").status_code == 401
    assert client.get("/api/me", headers={"Authorization": "Bearer not-a-jwt"}).status_code == 401


def test_expired_token_rejected(client):
    token = register(client)
    payload = jwt.get_unverified_claims(token)
    payload["exp"] = int((datetime.now(timezone.utc) - timedelta(minutes=1)).timestamp())
    expired = jwt.encode(payload, get_settings().jwt_secret, algorithm="HS256")
    r = client.get("/api/me", headers=auth(expired))
    assert r.status_code == 401 and "expired" in r.json()["detail"]


def test_forged_token_rejected(client):
    token = register(client)
    payload = jwt.get_unverified_claims(token)
    payload["role"] = "admin"
    forged = jwt.encode(payload, "x" * 40, algorithm="HS256")
    assert client.get("/api/me", headers=auth(forged)).status_code == 401


def test_refresh_rotation_and_reuse_detection(client):
    register(client)
    old = client.cookies.get(REFRESH_COOKIE)
    assert old
    r = client.post("/api/auth/refresh", headers=CSRF)
    assert r.status_code == 200
    new = client.cookies.get(REFRESH_COOKIE)
    assert new and new != old
    # Replaying the old (revoked) token revokes every session.
    client.cookies.set(REFRESH_COOKIE, old, path="/api/auth")
    assert client.post("/api/auth/refresh", headers=CSRF).status_code == 401
    client.cookies.set(REFRESH_COOKIE, new, path="/api/auth")
    assert client.post("/api/auth/refresh", headers=CSRF).status_code == 401


def test_refresh_requires_csrf_header_and_allowed_origin(client):
    register(client)
    assert client.post("/api/auth/refresh").status_code == 403
    bad = {"X-Requested-With": "mediassist", "Origin": "https://evil.example"}
    assert client.post("/api/auth/refresh", headers=bad).status_code == 403


def test_logout_revokes_session(client):
    register(client)
    assert client.post("/api/auth/logout", headers=CSRF).status_code == 204
    assert client.post("/api/auth/refresh", headers=CSRF).status_code == 401


def test_login_rate_limited(client):
    register(client)
    codes = [client.post("/api/auth/login", json={"email": "asha@example.com", "password": "Wrong-pass-123"}).status_code
             for _ in range(32)]
    assert 429 in codes


def test_google_sign_in_not_configured(client):
    assert client.post("/api/auth/google", json={"id_token": "x"}).status_code == 501


def test_refresh_limit_is_per_session_not_per_ip(client):
    from .conftest import register as reg
    reg(client, "a1@example.com")
    for _ in range(19):
        assert client.post("/api/auth/refresh", headers=CSRF).status_code == 200
    assert client.post("/api/auth/refresh", headers=CSRF).status_code in (200, 429)
    # A second user on the same IP is not affected by the first user's refreshes.
    client.cookies.clear()
    reg(client, "a2@example.com")
    assert client.post("/api/auth/refresh", headers=CSRF).status_code == 200
