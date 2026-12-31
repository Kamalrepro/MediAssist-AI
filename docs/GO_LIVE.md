# Go live: host it, share it, publish it on Google Play

This is the step-by-step path from "code on my laptop" to "real users in Kolkata are using it", in three stages.
Do them in order: each stage is a gate for the next.

| Stage | Who uses it | Data allowed | Monthly cost (approx.) | Time to set up |
| --- | --- | --- | --- | --- |
| 1. Free demo | You, investors, friends | **Sample data only** | ₹0 | 30–60 min |
| 2. Pilot (production) | 50–500 real users in Kolkata | Real data, after the checklist below | ₹2,500–6,000 | 1 day |
| 3. Google Play | Anyone on Android | Same as stage 2 | + one-time US$25 | 3–5 weeks (testing period) |

---

## Stage 1 — Free demo (sample data only)

Two equivalent options; pick one.

**Option A — Cloudflare Pages (frontend) + Render (API) + Neon (database).** Recommended for India: Cloudflare
serves the app from edge locations in India, and its free plan has no commercial-use restriction for static sites.

1. Push this folder to a private GitHub repository.
2. Database and API: follow steps 2–7 of `DEPLOYMENT.md` (Neon + Render). Note the API URL, e.g.
   `https://mediassist-api.onrender.com`.
3. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → choose the repository.
   - Root directory: `frontend` · Build command: `npm ci && npm run build` · Output directory: `out`
   - Environment variable: `API_ORIGIN = https://mediassist-api.onrender.com`
4. Deploy. The file `frontend/functions/api/[[path]].js` forwards `/api/*` to Render, so the app and API share one
   origin (the refresh cookie and CSRF check need that).
5. On Render, set `FRONTEND_ORIGINS=https://<your-project>.pages.dev`.
6. Run the smoke test in `DEPLOYMENT.md`.

Free-tier limits that matter: static pages are free and unlimited; every `/api/*` call runs the Pages Function,
and those count against the Workers free quota of 100,000 requests per day (resets midnight UTC). That is plenty
for a demo; the paid Workers plan is US$5/month if you outgrow it.

**Option B — Vercel + Render + Neon.** Already configured (`frontend/vercel.json`). Vercel Hobby is for
non-commercial use only, so move to Option A or Vercel Pro before you charge anyone.

**The Gemini free tier may be used by Google to improve its products. Never let real patients use a stage-1 build.**
Keep `DEMO_MODE=true` so the "sample data" banner and the upload acknowledgement stay on.

---

## Stage 2 — Production pilot (real users)

### 2.1 Before any real patient data (non-negotiable)

- [ ] **AI on a paid tier with a data-processing agreement** (Gemini with billing on, or Claude/OpenAI API). Paid
      tiers do not train on your data. Set `AI_PROVIDER` and the key on the server only — never in the frontend.
- [ ] **Database in India with backups**: e.g. AWS RDS Postgres in `ap-south-1` (Mumbai) or Neon paid in an Indian /
      nearest region, with point-in-time restore. Test one restore.
- [ ] **Keys in a secret manager**, `DOCUMENT_ENCRYPTION_KEY` backed up offline (losing it loses every document).
- [ ] **Privacy policy completed**: fill the bracketed blanks in `/privacy-policy` (company name, grievance officer,
      address, email) and have a lawyer review it against the DPDP Act and Rules.
- [ ] `DEMO_MODE=false`, `ENVIRONMENT=production`, Sentry DSN set, email (SMTP) set for password resets.
- [ ] Doctor verification: an admin checks NMC/WBMC registration numbers before any listing is marked verified
      (`docs/ADMIN.md`). Unverified listings are clearly labelled; nothing is invented.
- [ ] A doctor advisor has reviewed the safety rules in `docs/SAFETY.md`.

### 2.2 Host it with load balancing (one server, several API copies)

The `deploy/` folder runs the whole stack behind **Caddy** (automatic HTTPS + load balancer):

```
Internet ──HTTPS──> Caddy ──least-connections──> api-1, api-2, api-3 (FastAPI, stateless)
                      │                               │
                      └── static PWA (frontend/out)   ├── Redis (shared rate limits)
                                                      └── Postgres (managed, Mumbai)
```

1. Rent a VPS in Mumbai: AWS Lightsail / EC2 `ap-south-1`, DigitalOcean BLR1, or similar — 2 vCPU / 4 GB is enough
   for the pilot (about ₹1,500–3,000/month).
2. Buy a domain (e.g. `mediassist.in`, ~₹800/year) and point an `A` record for `app.mediassist.in` to the server IP.
3. On the server:
   ```sh
   sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 git nodejs npm
   git clone <your repo> mediassist && cd mediassist/deploy
   cp .env.example .env && nano .env        # domain, DATABASE_URL, keys, AI key, SMTP, Sentry
   ./deploy.sh                              # builds the PWA, migrates once, starts caddy + 3 API copies + redis
   ```
4. Create the first admin: `docker compose -f docker-compose.prod.yml exec api python -m app.cli create-admin you@…`
5. Check `https://app.mediassist.in/api/health` a few times — the `instance` field changes as Caddy spreads requests.

Scaling: `docker compose -f docker-compose.prod.yml up -d --scale api=5` adds copies with no code change (the API
keeps no state in memory; rate limits live in Redis). Caddy removes an unhealthy copy within seconds. Tested here:
3 copies shared traffic 11/10/9, and with one copy killed mid-test under 100 users there were 0 failed requests
out of 2,397 (`docs/TESTING.md`). Beyond one server, put two servers behind an AWS Application Load Balancer —
see `docs/SCALING.md`.

Updates: run `./deploy.sh` again. It pulls, rebuilds, runs database migrations once, then restarts the API copies;
expect a few seconds of restart. For zero-downtime updates use two servers behind a load balancer (`docs/SCALING.md`).

### 2.3 Share it with real users

- **Link + QR code**: share `https://app.mediassist.in`. Print a QR code for partner clinics and pharmacies in
  Kolkata (any free QR generator).
- **Install as an app (works today, no store needed)**: on Android Chrome the app offers "Install"; on iPhone,
  Safari → Share → *Add to Home Screen*. It opens full screen with its own icon.
- **Invite in waves**: 20 people you know → 100 from one partner clinic → open sign-up. Watch Sentry and the
  admin audit log after each wave.
- **Feedback**: add a WhatsApp number or Google Form link to the footer; review weekly.
- Keep "Not a medical device, does not diagnose" visible in every message you send about the app.

---

## Stage 3 — Google Play (Android)

The Android app is a **Trusted Web Activity (TWA)**: a thin Android shell that opens your PWA full-screen. One
codebase, every web update reaches the app instantly, no separate Android code to maintain. Files: `android/`.

1. **Developer account**: play.google.com/console → pay the one-time US$25 fee.
   - *Personal account*: must run a closed test (step 5) before production.
   - *Organization account*: needs your company registered and a D-U-N-S number (free, can take a few weeks);
     exempt from the 12-tester rule. If you have formed a company for MediAssist, choose this.
2. **Build the app bundle** (on your laptop, needs Java 17 + Node):
   ```sh
   npm i -g @bubblewrap/cli
   cd android && bubblewrap init --manifest https://app.mediassist.in/manifest.webmanifest
   bubblewrap build          # creates app-release-bundle.aab and a signing key — BACK UP the key
   ```
   Package name is `in.mediassist.app` in `twa-manifest.json`; change it now if you want another (it can never
   change after publishing).
3. **Link the app to your website**: `bubblewrap fingerprint` prints the SHA-256; put it (and Play's app-signing
   SHA-256 from Console → Setup → App signing) into `frontend/public/.well-known/assetlinks.json`, redeploy, and
   check `https://app.mediassist.in/.well-known/assetlinks.json`. Without this, the app shows a browser bar.
4. **Store listing and policy forms** (Console → Policy → App content):
   - Privacy policy URL: `https://app.mediassist.in/privacy-policy` (also linked inside the app footer).
   - **Health apps declaration**: choose *Medical → Medical reference and education* and *Medication and pain
     management*. Do **not** claim diagnosis.
   - **Data safety**: declare health info, files/docs, email; encrypted in transit; users can request deletion
     (the app has export and delete-account in Settings).
   - Content rating questionnaire, target audience 18+, ads: none.
   - Screenshots: use the phone screenshots from the demo (sample data only).
5. **Closed test (personal accounts)**: create a closed testing track, upload the `.aab`, add at least 12 testers'
   Gmail addresses, and keep them opted in for 14 days straight. Ask them to actually use it; if anyone drops out the
   clock can reset, so recruit 15–20.
6. **Apply for production** from the Console dashboard, answer the questions about your test, then roll out
   (start at 20% of users).

---

## Cost summary (pilot, per month)

| Item | Approx. |
| --- | --- |
| VPS Mumbai 2 vCPU/4 GB | ₹1,500–3,000 |
| Managed Postgres with backups | ₹0–2,000 (Neon paid / RDS micro) |
| AI (paid Gemini Flash, ~3,000 analyses) | ₹500–1,500 |
| Domain, email, Sentry free | ~₹100 |
| **Total** | **₹2,500–6,000** + US$25 once for Play |
