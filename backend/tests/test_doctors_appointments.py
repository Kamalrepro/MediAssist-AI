from datetime import date, timedelta

import httpx
import respx

from app.db import SessionLocal
from app.models import User

from .conftest import auth, register

OVERPASS = "https://overpass-api.de/api/interpreter"
LAT, LON = 22.5726, 88.3639  # Kolkata

ELEMENTS = [
    {"type": "node", "id": 1, "lat": 22.5730, "lon": 88.3640,
     "tags": {"amenity": "doctors", "name": "Sample Heart Clinic", "healthcare:speciality": "cardiology",
              "phone": "+91 00000 00001", "website": "https://clinic.example/book", "addr:city": "Kolkata"}},
    {"type": "node", "id": 2, "lat": 22.5800, "lon": 88.3700,
     "tags": {"amenity": "clinic", "name": "Sample Family Clinic", "healthcare:speciality": "general"}},
    {"type": "way", "id": 3, "center": {"lat": 22.5750, "lon": 88.3650},
     "tags": {"amenity": "hospital", "name": "Sample General Hospital"}},
    {"type": "node", "id": 4, "lat": 22.5740, "lon": 88.3660, "tags": {"amenity": "dentist", "name": "Sample Dental Care"}},
    {"type": "node", "id": 5, "lat": 22.5741, "lon": 88.3661, "tags": {"amenity": "clinic"}},  # unnamed: dropped
    {"type": "node", "id": 6, "lat": 23.5, "lon": 88.9, "tags": {"amenity": "doctors", "name": "Far Away Clinic"}},
]


def mock_overpass(status=200):
    return respx.post(OVERPASS).mock(return_value=httpx.Response(status, json={"elements": ELEMENTS}))


def search(client, token, **params):
    return client.get("/api/doctors/search", headers=auth(token), params={"lat": LAT, "lon": LON, **params})


@respx.mock
def test_search_returns_real_listings_without_invented_data(client, token):
    route = mock_overpass()
    r = search(client, token, radius_km=5)
    assert r.status_code == 200
    body = r.json()
    names = [d["name"] for d in body["results"]]
    assert "Far Away Clinic" not in names and len(names) == 4
    assert all(d["rating"] is None and d["fee"] is None for d in body["results"])  # OSM has none; none invented
    assert all(d["availability"]["live"] is False for d in body["results"])
    assert all(d["attribution"] == "© OpenStreetMap contributors, ODbL" for d in body["results"])
    assert route.calls[0].request.headers["user-agent"].startswith("MediAssistAI")
    # Second identical search is served from cache (respects Overpass usage policy).
    search(client, token, radius_km=5)
    assert route.call_count == 1


@respx.mock
def test_specialty_and_text_filters(client, token):
    mock_overpass()
    cardio = search(client, token, specialty="Cardiologist").json()["results"]
    assert [d["name"] for d in cardio] == ["Sample Heart Clinic"]
    gp = [d["name"] for d in search(client, token, specialty="General Physician").json()["results"]]
    assert "Sample Dental Care" not in gp and "Sample Heart Clinic" not in gp and "Sample Family Clinic" in gp
    assert [d["name"] for d in search(client, token, q="dental").json()["results"]] == ["Sample Dental Care"]


@respx.mock
def test_rating_fee_and_availability_filters_exclude_unknowns(client, token):
    mock_overpass()
    assert search(client, token, min_rating=4).json()["results"] == []
    assert search(client, token, max_fee=500).json()["results"] == []
    assert search(client, token, available_only="true").json()["results"] == []


@respx.mock
def test_directory_outage_is_reported_not_hidden(client, token):
    mock_overpass(status=504)
    body = search(client, token).json()
    assert body["results"] == [] and "busy" in body["errors"][0]


def test_invalid_coordinates_and_specialty(client, token):
    assert search(client, token, lat=999).status_code == 422 if False else client.get(
        "/api/doctors/search", headers=auth(token), params={"lat": 999, "lon": 0}).status_code == 422
    assert search(client, token, specialty="Astrologer").status_code == 422


def make_admin(email="asha@example.com"):
    with SessionLocal() as db:
        u = db.query(User).filter(User.email == email).first()
        u.role = "admin"
        db.commit()


@respx.mock
def test_admin_verification_marks_listing_verified_and_ranks_first(client, token):
    mock_overpass()
    assert client.post("/api/admin/doctor-verifications", headers=auth(token), json={}).status_code == 403
    make_admin()
    r = client.post("/api/admin/doctor-verifications", headers=auth(token), json={
        "doctor_id": "osm:way/3", "doctor_name": "Sample General Hospital", "registration_number": "SAMPLE-123",
        "council": "Sample State Medical Council", "consultation_fee_inr": 400,
        "evidence_note": "Checked registration on the NMC Indian Medical Register (sample)"})
    assert r.status_code == 201
    results = search(client, token).json()["results"]
    assert results[0]["name"] == "Sample General Hospital"
    assert results[0]["registration"]["verified"] is True
    assert results[0]["fee"]["amount"] == 400
    assert [d["name"] for d in search(client, token, verified_only="true").json()["results"]] == ["Sample General Hospital"]


@respx.mock
def test_slots_are_never_simulated(client, token):
    mock_overpass()
    search(client, token)
    s = client.get("/api/doctors/slots/osm:node/1", headers=auth(token)).json()
    assert s["live"] is False and s["slots"] == [] and s["booking_url"] == "https://clinic.example/book"


@respx.mock
def test_save_and_unsave_doctor(client, token):
    mock_overpass()
    search(client, token)
    saved = client.post("/api/doctors/saved/osm:node/1", headers=auth(token)).json()
    assert client.get("/api/doctors/saved", headers=auth(token)).json()[0]["name"] == "Sample Heart Clinic"
    assert client.delete(f"/api/doctors/saved/{saved['saved_id']}", headers=auth(token)).status_code == 204


@respx.mock
def test_appointment_lifecycle(client, token):
    mock_overpass()
    search(client, token)
    day = (date.today() + timedelta(days=3)).isoformat()
    payload = {"doctor_id": "osm:node/1", "appointment_date": day, "appointment_time": "10:30",
               "consult_type": "in_person", "booking_channel": "phone", "user_confirms_booked_with_clinic": True}
    assert client.post("/api/appointments", headers=auth(token),
                       json={**payload, "user_confirms_booked_with_clinic": False}).status_code == 422
    past = (date.today() - timedelta(days=1)).isoformat()
    assert client.post("/api/appointments", headers=auth(token), json={**payload, "appointment_date": past}).status_code == 422
    assert client.post("/api/appointments", headers=auth(token), json={**payload, "appointment_time": "25:00"}).status_code == 422

    appt = client.post("/api/appointments", headers=auth(token), json=payload).json()
    assert appt["verified_by_provider"] is False and "not verified" in appt["label"]
    reminders = client.get("/api/reminders", headers=auth(token)).json()
    assert len(reminders) == 2 and all(r["title"].startswith("Appointment") for r in reminders)

    new_day = (date.today() + timedelta(days=5)).isoformat()
    r = client.patch(f"/api/appointments/{appt['id']}", headers=auth(token),
                     json={"appointment_date": new_day, "appointment_time": "11:00", "user_confirms_changed_with_clinic": True})
    assert r.json()["date"] == new_day
    c = client.post(f"/api/appointments/{appt['id']}/cancel", headers=auth(token)).json()
    assert c["status"] == "cancelled" and "cancel with the clinic" in c["reminder"]
    assert client.get("/api/reminders", headers=auth(token)).json() == []
    dash = client.get("/api/me/dashboard", headers=auth(token)).json()
    assert dash["upcoming_appointments"] == [] and dash["past_appointments"][0]["status"] == "cancelled"


def test_reminder_cron_requires_secret_and_sends(client, token):
    assert client.post("/api/internal/cron/send-reminders").status_code == 403
    assert client.post("/api/internal/cron/send-reminders", headers={"X-Cron-Secret": "wrong"}).status_code == 403
    client.post("/api/reminders", headers=auth(token), json={"title": "Book CBC test", "kind": "test",
                                                            "due_at": "2020-01-01T09:00:00Z"})
    r = client.post("/api/internal/cron/send-reminders", headers={"X-Cron-Secret": "test-cron-secret"}).json()
    assert r["processed"] == 1 and r["email_sent"] == 0  # SMTP not configured in tests


def test_appointment_for_unknown_doctor(client, token):
    with respx.mock:
        respx.post(OVERPASS).mock(return_value=httpx.Response(200, json={"elements": []}))
        r = client.post("/api/appointments", headers=auth(token), json={
            "doctor_id": "osm:node/999999", "appointment_date": (date.today() + timedelta(days=1)).isoformat(),
            "appointment_time": "10:00", "consult_type": "online", "booking_channel": "external_link",
            "user_confirms_booked_with_clinic": True})
    assert r.status_code == 404


def test_doctor_id_injection_rejected(client, token):
    r = client.get("/api/doctors/listing/osm:node/1;out;", headers=auth(token))
    assert r.status_code == 404
    other = register(client, email="x@example.com")
    assert client.get("/api/doctors/listing/evil:abc", headers=auth(other)).status_code == 404
