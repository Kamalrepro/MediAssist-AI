# Deployment (free tier)

## Chosen stack and why

| Layer | Choice | Free-tier facts that matter (checked Dec 2026) |
| --- | --- | --- |
| Database | **Neon Postgres** | 1 GB storage and 100 CU-hours per project per month, scales to zero after 5 min idle, no card, no time limit ([Neon](https://neon.com/faqs/free-plan-limits-and-quotas)) |
| Backend | **Render** free web service (Docker) | Sleeps after 15 min without traffic, about 1 min to wake; 750 instance-hours/month; disk is wiped on restart, so documents are stored encrypted in Postgres ([Render](https://render.com/docs/free)) |
| Frontend | **Vercel** Hobby | Free, but **non-commercial personal use only**; commercial use needs Pro ([Vercel](https://vercel.com/docs/limits/fair-use-guidelines)). Cloudflare Pages also hosts the same static build |
| AI | **Gemini** free tier | Free quota is an "Unpaid Service": Google may use prompts and files to improve products and human reviewers may read them ([terms](https://ai.google.dev/terms)). **Synthetic data only.** Turning on billing makes it a Paid Service |
| Doctor data | **OpenStreetMap Overpass** | Public instance asks apps to stay far below 10,000 queries/day and send an identifying User-Agent; results are cached 24 h per area ([OSM wiki](https://wiki.openstreetmap.org/wiki/Overpass_API)) |
| Scheduler | **GitHub Actions** cron | Calls the reminder and retention endpoints |

Not chosen: **Supabase** free projects pause after a week without activity and have no backups
([Supabase](https://supabase.com/docs/guides/platform/free-project-pausing)), which suits a demo but not a health
record store. **Cloudflare Workers** cannot run the Python/Tesseract backend as-is. **Hugging Face Spaces** are aimed
at ML demos and are not a fit for an authenticated API holding health data. **Render Postgres** free databases expire.

**Conclusion:** this free stack is suitable for a **demo with synthetic data**. It is not suitable for real patient
data until the items in PRODUCTION_READINESS.md are done (paid AI tier with a data-processing agreement, India data
residency, backups with point-in-time restore, no cold starts, commercial hosting terms).

## Steps (about 30 minutes)

1. **Code**: push this folder to a new private GitHub repository.
2. **Database (Neon)**: sign up at neon.com → New project → region *AWS Asia Pacific (Singapore)* or the closest to
   India → copy the connection string. Change the prefix to `postgresql+psycopg://`.
3. **Secrets**: locally run `cd backend && pip install -r requirements.txt && python -m app.cli gen-keys`. Store the
   output in a password manager. Keep `DOCUMENT_ENCRYPTION_KEY` safe; losing it loses every document.
4. **AI key**: aistudio.google.com/apikey → Create API key (free tier; sample data only).
5. **Backend (Render)**: render.com → New → Blueprint → pick the repo (uses `render.yaml`). Fill the secret env vars:
   `DATABASE_URL`, `JWT_SECRET`, `DOCUMENT_ENCRYPTION_KEY`, `CRON_SECRET`, `GEMINI_API_KEY`,
   `OVERPASS_USER_AGENT`, and `FRONTEND_ORIGINS` (fill after step 6, then redeploy). Migrations run on start.
   Check `https://<service>.onrender.com/api/ready` returns `{"status":"ready"}`.
6. **Frontend (Vercel)**: in `frontend/vercel.json` replace `REPLACE-WITH-YOUR-BACKEND` with your Render hostname,
   commit, then vercel.com → Add New Project → import the repo → Root directory `frontend` → Deploy. No environment
   variables are needed.
7. **Origins**: set Render's `FRONTEND_ORIGINS` to the Vercel URL and redeploy.
8. **Scheduler**: GitHub repo → Settings → Secrets → Actions: add `API_URL` (Render URL) and `CRON_SECRET`.
9. **Admin**: Render → Shell (or locally with the Neon URL): `ADMIN_PASSWORD='...' python -m app.cli create-admin you@example.com`.
10. **Smoke test** (below). Only then call the deployment done.

## Smoke test

```bash
API=https://<service>.onrender.com WEB=https://<project>.vercel.app
curl -fsS $API/api/ready                      # {"status":"ready","database":"ok"} (first call may take ~1 min: cold start)
curl -fsS $WEB/api/config | head -c 300       # proxied through Vercel; ai.configured should be true
curl -sI $WEB | grep -i strict-transport      # HSTS present
cd frontend && E2E_BASE_URL=$WEB npx playwright test --project=desktop -g "landing|redirect"
```

Then in a browser: register → upload `frontend/e2e/fixtures/sample-prescription.png` → confirm → explanation;
search doctors in your city; record and cancel an appointment; export and delete the account.

## Upgrade path

| When | Change | Approx. cost |
| --- | --- | --- |
| Any real patient data | Gemini billing (Paid Service) or Claude/OpenAI with zero-retention terms; DPA signed | usage-based, see COSTS.md |
| Cold starts hurt | Render paid instance (no spin-down) | see render.com/pricing |
| Commercial launch | Vercel Pro, or Cloudflare Pages | see vercel.com/pricing |
| Storage > 1 GB or need PITR | Neon Launch ($0.106/CU-hour, $0.35/GB-month) | usage-based |
| India data residency | Move DB + API to an India region (e.g. AWS ap-south-1 Mumbai) | see SCALING.md |
