# Scaling roadmap

| Stage | Users | Changes |
| --- | --- | --- |
| Now | demo, ≤1,000 registered, 100 concurrent | One API service (2 workers), Neon, static frontend, background tasks in-process, DB-backed cache. Load-tested at 100 concurrent users with 0 errors |
| 1 | ~10,000 registered | Paid always-on API instances (2+), Neon paid with autoscaling and PITR; move extraction to a queue (RQ/Celery on Redis, or a Postgres `SKIP LOCKED` job table) with retries; documents to S3-compatible object storage (Cloudflare R2 or S3 in Mumbai) encrypted client-side; Sentry + uptime checks; India region |
| 2 | 100,000 registered / 10,000 daily active | Horizontal API replicas behind a load balancer (APIs are stateless: JWT auth, DB/Redis rate-limit storage — set slowapi to Redis); read replica for dashboards; Redis cache for doctor search; self-hosted Overpass or a Geofabrik India extract in PostGIS; OpenTelemetry tracing; per-provider AI fallback (Gemini → Claude) and budget alerts |
| Later | — | Split the AI pipeline into its own service if its scaling differs (GPU/self-hosted models); pgvector for a curated guideline corpus; Hindi and Bengali UI and explanations (the schema already stores `preferred_language`) |

Already in place for growth: modular monolith boundaries, stateless JWT APIs, indexes on every user and time-ordered
query, provider abstractions (AI, doctor directories, storage, booking), structured JSON logs with request ids,
health/readiness endpoints, migrations, CI.

Note: slowapi uses in-memory limits per process today. With more than one instance, set its storage to Redis so
limits are shared.

## Doctor data and bookings: next integrations to investigate

- **ABDM Healthcare Professionals Registry / Health Facility Registry**: a government source for verified
  registrations; access requires ABDM integration approval.
- **State medical council and NMC registers**: no public API today; keep the admin verification workflow.
- **Booking partners** (e.g. Practo or hospital systems): only through their partner APIs and permissions; never
  scraping. The `availability.live` flag and the booking channel stay false/"external" until a real API confirms slots.

## Load balancing (implemented)

`deploy/` runs Caddy in front of N stateless API copies (`--scale api=N`) with least-connections routing, active
health checks (`/api/health`) and retries, plus Redis so rate limits are shared across copies. An nginx equivalent
is in `deploy/nginx.conf`. Measured: even spread across 3 copies, and 0 failed requests when one copy was killed
under 100 concurrent users (see TESTING.md). The refresh endpoint is limited per browser session, and sign-up/login
limits per IP are set high enough for Indian mobile carriers that put many users behind one IP (CGNAT).
Next step beyond one server: two VPSs (or ECS tasks) behind an AWS Application Load Balancer in `ap-south-1`.
Frontend on Cloudflare Pages: static files are unlimited; `/api/*` through the Pages Function counts against the
Workers free quota (100,000 requests/day), or serve `/api` from your own domain to skip the proxy.
