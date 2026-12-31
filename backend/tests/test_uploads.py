import io

from PIL import Image

from app.db import SessionLocal
from app.models import Document
from app.services.storage import load_document

from .conftest import FakeProvider, auth, good_extraction, prescription_image, register, use_provider


def upload(client, token, data, name="rx.png", kind="prescription", ack=True):
    return client.post("/api/documents", headers=auth(token), files={"file": (name, data)},
                       data={"kind": kind, "synthetic_ack": str(ack).lower()})


def test_valid_upload_is_encrypted_and_extracted(client, token):
    use_provider(FakeProvider([good_extraction()]))
    r = upload(client, token, prescription_image())
    assert r.status_code == 201, r.text
    body = r.json()
    a = client.get(f"/api/analyses/{body['analysis_id']}", headers=auth(token)).json()
    assert a["status"] == "awaiting_verification"
    assert len(a["extracted"]["medicines"]) == 2
    with SessionLocal() as db:
        doc = db.get(Document, body["document"]["id"])
        assert doc.encrypted_blob and b"JFIF" not in doc.encrypted_blob[:50]  # stored encrypted
        assert load_document(doc)[:3] == b"\xff\xd8\xff"  # decrypts to the re-encoded JPEG


def test_demo_mode_requires_synthetic_acknowledgement(client, token):
    r = upload(client, token, prescription_image(), ack=False)
    assert r.status_code == 422 and "demo" in r.json()["detail"].lower()


def test_wrong_file_types_rejected(client, token):
    assert upload(client, token, b"MZ\x90\x00 fake exe", name="virus.exe").status_code == 415
    assert upload(client, token, b"just some text", name="note.txt").status_code == 415
    # A text file renamed to .png is still rejected (content sniffing, not the extension).
    assert upload(client, token, b"<script>alert(1)</script>", name="x.png").status_code == 415


def test_empty_and_oversized_files(client, token):
    assert upload(client, token, b"").status_code == 422
    big = b"\x89PNG\r\n\x1a\n" + b"0" * (11 * 1024 * 1024)
    assert upload(client, token, big).status_code == 422


def test_corrupt_image_rejected(client, token):
    assert upload(client, token, b"\x89PNG\r\n\x1a\n" + b"garbage" * 100).status_code == 422


def test_pdf_with_javascript_blocked(client, token):
    evil = b"%PDF-1.4\n1 0 obj << /Type /Catalog /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >> endobj\n%%EOF"
    r = upload(client, token, evil, name="rx.pdf")
    assert r.status_code == 422 and "blocked" in r.json()["detail"]


def test_exif_metadata_is_stripped(client, token):
    use_provider(FakeProvider([good_extraction()]))
    r = upload(client, token, prescription_image(exif=True), name="photo.jpg")
    assert r.status_code == 201
    with SessionLocal() as db:
        data = load_document(db.get(Document, r.json()["document"]["id"]))
    assert b"SecretCameraMaker" not in data
    assert not Image.open(io.BytesIO(data)).getexif()


def test_duplicate_upload_detected(client, token):
    use_provider(FakeProvider([good_extraction()]))
    img = prescription_image()
    first = upload(client, token, img)
    second = upload(client, token, img)
    assert second.status_code == 409
    assert second.json()["detail"]["document_id"] == first.json()["document"]["id"]


def test_users_cannot_access_each_others_documents(client, token):
    use_provider(FakeProvider([good_extraction()]))
    body = upload(client, token, prescription_image()).json()
    other = register(client, email="ravi@example.com")
    assert client.get(f"/api/documents/{body['document']['id']}/file", headers=auth(other)).status_code == 404
    assert client.get(f"/api/analyses/{body['analysis_id']}", headers=auth(other)).status_code == 404
    assert client.delete(f"/api/documents/{body['document']['id']}", headers=auth(other)).status_code == 404


def test_delete_document(client, token):
    use_provider(FakeProvider([good_extraction()]))
    body = upload(client, token, prescription_image()).json()
    assert client.delete(f"/api/documents/{body['document']['id']}", headers=auth(token)).status_code == 204
    assert client.get(f"/api/analyses/{body['analysis_id']}", headers=auth(token)).status_code == 404


def test_no_ai_consent_means_no_ai_call(client):
    consents = {"terms": True, "privacy_notice": True, "health_data_processing": True, "ai_processing": False}
    token = register(client, consents=consents)
    fake = use_provider(FakeProvider([good_extraction()]))
    body = upload(client, token, prescription_image()).json()
    assert body["analysis_status"] == "needs_ai_consent"
    assert fake.calls == []
