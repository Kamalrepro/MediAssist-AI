# Testing

## Results (29 Dec 2026, this repository)

| Suite | Count | Result | Where |
| --- | --- | --- | --- |
| Backend unit, integration, API, auth, security, upload, OCR, AI-safety, red-flag, doctor, appointment, privacy tests | 80 | all pass (PostgreSQL 16, Tesseract 5) | `backend/tests` |
| End-to-end, desktop Chrome (incl. health record, medicine schedule, public privacy policy) | 10 | all pass | `frontend/e2e` |
| End-to-end, mobile (Pixel 7 profile) incl. no sideways scrolling on 6 pages | 10 | all pass | `frontend/e2e` |
| Load balancing: nginx least-conn → 3 API copies + Redis | 30 requests, then 100 users with one copy killed mid-run | spread 11/10/9; shared login limit across copies (10×401 then 429); failover 2,397 requests, 0 failures | `deploy/nginx.conf` |
| Unit: doctor-match reasons, medicine schedule | 11 | all pass | `frontend/tests/insights.test.mjs` |
| Load: 100 concurrent users, 90 s | 3,321 requests | 0 failures; p95 ≤ 39 ms on read endpoints; registration p50 ~780 ms (bcrypt) | `loadtest/locustfile.py` |
| Production start (migrations + gunicorn, ENVIRONMENT=production) | — | starts, `/api/ready` ok, HSTS/CSP present | DEPLOYMENT.md |

Edge cases covered: unreadable and non-medical documents, handwritten low-confidence names, many medicines, missing
dosage/duration, wrong file types and renamed files, corrupt images, oversized and empty files, malicious PDFs,
EXIF/GPS stripping, duplicate uploads, expired and forged tokens, refresh-token replay, CSRF, SQL-injection and XSS
payloads, other users' documents (IDOR), directory outages, invalid coordinates and doctor ids, unavailable slots (never
simulated), AI provider failures and garbage JSON, prompt injection in documents, LLM attempts to declare emergencies,
unsafe advice, fabricated medicines and unsourced side effects.

Not yet tested: real LLM accuracy on real prescriptions (needs a key and a clinical test set; see SAFETY.md), Docker
image build (no Docker engine in the build environment; the start command itself was tested), email/push delivery
against real providers, Google sign-in, Google Places.

## How to run

```bash
# backend
createdb mediassist_test && cd backend && pytest -q

# end-to-end (from repo root): start a mock directory, the API and the static site, then Playwright
node frontend/e2e/mock-overpass.mjs &
(cd backend && OVERPASS_URL=http://127.0.0.1:8099/ RATE_LIMIT_REGISTER=200/minute uvicorn app.main:app --port 8000 &)
(cd frontend && npm run build && node scripts/serve-local.mjs 3000 &)
cd frontend && npx playwright test

# load
locust -f loadtest/locustfile.py --host http://localhost:3000 -u 100 -r 5 -t 90s --headless
```
