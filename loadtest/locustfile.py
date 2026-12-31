"""Load test: 100 concurrent users browsing dashboard, records, doctor search and appointments.
Run: locust -f loadtest/locustfile.py --host http://localhost:3000 -u 100 -r 10 -t 2m --headless
(AI calls are excluded: they are bounded by the provider's own rate limit, not by this server.)"""
import random
import uuid

from locust import HttpUser, between, task

CONSENTS = {"terms": True, "privacy_notice": True, "health_data_processing": True, "ai_processing": False,
            "location": True, "notifications": True}


class Patient(HttpUser):
    wait_time = between(1, 4)

    def on_start(self):
        email = f"load-{uuid.uuid4().hex[:12]}@example.com"
        r = self.client.post("/api/auth/register", json={"email": email, "password": "Load-test-2026", "consents": CONSENTS},
                             name="/api/auth/register")
        self.h = {"Authorization": f"Bearer {r.json()['access_token']}"} if r.ok else {}

    @task(5)
    def dashboard(self):
        self.client.get("/api/me/dashboard", headers=self.h, name="/api/me/dashboard")

    @task(3)
    def documents(self):
        self.client.get("/api/documents", headers=self.h, name="/api/documents")

    @task(3)
    def doctors(self):
        self.client.get("/api/doctors/search", headers=self.h, name="/api/doctors/search",
                        params={"lat": 22.5726, "lon": 88.3639, "radius_km": 5,
                                "specialty": random.choice(["Any", "Cardiologist", "General Physician"])})

    @task(1)
    def appointments(self):
        self.client.get("/api/appointments", headers=self.h, name="/api/appointments")

    @task(1)
    def config(self):
        self.client.get("/api/config", name="/api/config")
