# Production-readiness assessment

**Verdict: ready as a demo with synthetic data. Not ready for real patients.** The engineering foundations are in
place and tested; what remains is mostly clinical, legal and operational, plus paid tiers that a free stack cannot give.

## Ready

- Complete user journey: registration with consent → upload (photo, PDF, camera) → OCR + vision AI reading → user
  verification → explanation with sources → red-flag escalation → next steps and reminders → doctor search with map →
  appointment record, reschedule, cancel → dashboard → export and delete.
- Security controls in SECURITY.md, with automated tests; load-tested for the initial 100-concurrent-user target.
- Safety guarantees in SAFETY.md enforced in code and covered by tests.
- Provider-independent AI (Gemini, Claude, OpenAI, OpenAI-compatible open-source) and doctor directories (OSM, Google).
- Deployment configs, CI, scheduled jobs, documentation.
- Load-balanced production stack (`deploy/`: Caddy + scalable API copies + Redis), failover tested.
- Long-term health record timeline, daily medicine schedule from the prescription, explained doctor matching.
- Android packaging as a Trusted Web Activity (`android/`), Play Store steps in GO_LIVE.md; privacy policy page
  (template — blanks must be completed and reviewed by a lawyer).

## Blockers before real patient data

| # | Item | Owner |
| --- | --- | --- |
| 1 | Medical director signs off red-flag rules, prompts and all patient-facing wording; clinical test set of 300+ de-identified prescriptions with measured accuracy | Clinical |
| 2 | Paid AI tier with a data-processing agreement and no training on data (Gemini paid, Claude, or OpenAI with zero retention); free Gemini must not see real data | Business |
| 3 | Legal: privacy notice and terms (DPDP), regulatory opinion on CDSCO medical-device-software status and Telemedicine Guidelines, grievance officer, breach runbook | Legal |
| 4 | Minimum age 18 at sign-up until verifiable parental consent exists | Product (small code change) |
| 5 | Paid hosting: always-on API, Neon paid with point-in-time restore, weekly encrypted `pg_dump`, India region preferred; commercial frontend plan | Engineering |
| 6 | Independent penetration test; ClamAV (or equivalent) enabled for uploads | Security |
| 7 | Monitoring: Sentry DSN, uptime alerts on `/api/ready`, Redis-backed rate limiting when running more than one instance | Engineering |
| 8 | Run end-to-end tests against the deployed URL after every deploy | Engineering |

## Functionality not yet operational

| Feature | Why | What makes it work |
| --- | --- | --- |
| AI reading in your deployment | Needs your API key | `GEMINI_API_KEY` (or another provider), see ENVIRONMENT.md |
| Ratings and review counts | OSM has none | `GOOGLE_PLACES_API_KEY` + `DOCTOR_PROVIDERS=osm,google` |
| Live appointment slots and in-app booking | No legitimate public booking API connected | A partner API agreement; the code already separates live and unverified availability |
| Verified credentials at scale | NMC register has no public API | Admin verification now; ABDM HPR integration later |
| Email and push reminders | Need SMTP and VAPID keys | ENVIRONMENT.md |
| Google sign-in | Needs OAuth client | `GOOGLE_CLIENT_ID` |
| Hindi and Bengali | Not translated yet | Translation of UI strings and prompts; language field already stored |
