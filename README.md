# MediAssist AI

Helps people in India understand their prescriptions and lab reports, see what to do next, and find doctors nearby.
It reads a photo or PDF, asks the person to confirm what was read, explains each medicine in plain English with
sources, flags anything unclear for the doctor, and escalates danger signs with fixed rules that point to 112.

**It does not diagnose, prescribe or change treatment, and it is not a medical device.** See
[docs/PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md) before any use with real patients.

## Status

| Part | State |
| --- | --- |
| Backend API (FastAPI, Postgres) | Built and tested: 79 automated tests pass against PostgreSQL 16 |
| Frontend (Next.js PWA) | Built and tested: 16 browser tests pass (desktop and mobile Chrome) |
| Load | 100 concurrent users, 0 errors, p95 under 40 ms on read endpoints (local, 2 workers) |
| Live demo | Hosted on claude.ai with sample data; reads photos and PDFs (PDF.js), explanations use Claude through the page |
| Your deployment | Needs your accounts (Neon, Render, Vercel, Google AI Studio): about 30 minutes, see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md); real users and Play Store: [docs/GO_LIVE.md](docs/GO_LIVE.md) |

## Repository layout

```
backend/            FastAPI modular monolith
  app/ai/           provider-independent LLM layer, prompts, safety guards, red-flag rules, drug references (RAG)
  app/doctors/      doctor directory providers (OpenStreetMap, Google Places) + ranking + admin verification
  app/services/     analysis pipeline, file validation/OCR, encrypted storage, notifications
  app/routers/      REST endpoints (auth, profile/consent, documents/analyses, doctors, appointments, reminders, admin)
  alembic/          database migrations
  tests/            unit, integration, API, security and medical-safety tests
frontend/           Next.js 15 + TypeScript + Tailwind, static export, PWA
  components/screens/  all pages (shared by the real app and the demo build)
  demo/             demo build: in-browser API + the same safety rules, bundled with esbuild
  e2e/              Playwright end-to-end tests
loadtest/           Locust load test
docs/               architecture, database, API, deployment, security, safety, costs, scaling, admin guides
render.yaml         Render blueprint for the API
docker-compose.yml  local Postgres + API
.github/workflows/  CI (tests + builds) and scheduled reminder/retention jobs
```

## Run it locally

```bash
# 1. Database
docker compose up -d db                       # or any PostgreSQL 14+

# 2. Backend
cd backend
pip install -r requirements-dev.txt           # Tesseract OCR must be installed (apt install tesseract-ocr)
cp .env.example .env                          # set DATABASE_URL, ENVIRONMENT=development, FRONTEND_ORIGINS=http://localhost:3000
python -m app.cli gen-keys >> .env            # secrets
alembic upgrade head
uvicorn app.main:app --reload                 # API docs: http://localhost:8000/api/docs

# 3. Frontend
cd ../frontend && npm ci
npm run build && node scripts/serve-local.mjs 3000 http://127.0.0.1:8000   # http://localhost:3000
```

Without an AI key the app still works: uploads are read with Tesseract OCR only, and the UI says so.

## Tests

```bash
cd backend && pytest -q                                    # needs Postgres; uses database mediassist_test
cd frontend && npx playwright test                         # needs the stack running on :3000 (see docs/TESTING.md)
locust -f loadtest/locustfile.py --host http://localhost:3000 -u 100 -r 5 -t 90s --headless
```

## Documentation

[Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [API](docs/API.md) ·
[Environment](docs/ENVIRONMENT.md) · [Deployment](docs/DEPLOYMENT.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) ·
[Security and DPDP](docs/SECURITY.md) · [Medical safety](docs/SAFETY.md) · [Testing](docs/TESTING.md) ·
[Costs](docs/COSTS.md) · [Scaling](docs/SCALING.md) · [Administration](docs/ADMIN.md) ·
[Production readiness](docs/PRODUCTION_READINESS.md) · **[Go live: hosting, sharing, Google Play](docs/GO_LIVE.md)**
