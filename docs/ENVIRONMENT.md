# Environment configuration

All configuration is environment variables (see `backend/.env.example`). Secrets never go in the frontend: the only
frontend variable is `NEXT_PUBLIC_API_BASE`, which stays empty when `/api` is proxied.

| Variable | Required | What it is / how to get it |
| --- | --- | --- |
| ENVIRONMENT | yes | `production` turns on HSTS, secure cookies and mandatory encryption key |
| DATABASE_URL | yes | Neon: Dashboard → Connect → copy the connection string, change `postgresql://` to `postgresql+psycopg://`, keep `?sslmode=require` |
| JWT_SECRET, DOCUMENT_ENCRYPTION_KEY, CRON_SECRET | yes | `python -m app.cli gen-keys`. **Back up DOCUMENT_ENCRYPTION_KEY offline: without it documents cannot be decrypted** |
| FRONTEND_ORIGINS | yes | Your frontend URL(s), comma-separated, e.g. `https://mediassist.vercel.app` |
| DEMO_MODE | yes | `true` forces a "sample document" confirmation on every upload and shows the demo banner |
| AI_PROVIDER | no | `gemini` (default), `claude`, `openai`, `openai_compatible` |
| GEMINI_API_KEY | for AI | https://aistudio.google.com/apikey → Create API key. Free tier = data may be used by Google: sample data only |
| ANTHROPIC_API_KEY | for Claude | https://console.anthropic.com → API keys (paid) |
| OPENAI_API_KEY | for OpenAI | https://platform.openai.com/api-keys (paid) |
| OPENAI_COMPATIBLE_BASE_URL / _MODEL | for open-source | Any OpenAI-compatible server (vLLM, Ollama, a hosted inference API) running a vision model |
| DOCTOR_PROVIDERS | no | `osm` (default) or `osm,google` |
| OVERPASS_USER_AGENT | recommended | Identify your app and a contact email, as the Overpass usage policy asks |
| GOOGLE_PLACES_API_KEY | for ratings | Google Cloud console → enable "Places API (New)" → Credentials → API key; restrict it to that API and your server IP. Needs billing |
| GOOGLE_CLIENT_ID | for Google sign-in | Google Cloud console → APIs & Services → Credentials → OAuth client ID (Web), authorised origin = your frontend URL |
| SMTP_* , EMAIL_FROM | for email | Any SMTP service (e.g. Brevo, Resend, Amazon SES); free tiers exist |
| VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY | for push | From `gen-keys` |
| SENTRY_DSN | optional | Error tracking (Sentry has a free developer plan); PII sending is disabled in code |
| CLAMAV_HOST / CLAMAV_PORT | optional | A clamd service for malware scanning |
| RATE_LIMIT_* | optional | Defaults: register 20/min and login 30/min per IP (mobile carriers share IPs), refresh 20/min per session, upload 20/hour, others 120/min per user or IP. `RATE_LIMIT_STORAGE_URI=redis://…` shares limits across replicas |
| COOKIE_SAMESITE | optional | `lax` with the Vercel proxy; `none` only if the API is called cross-site |
