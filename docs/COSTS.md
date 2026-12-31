# Cost breakdown

All figures are estimates for planning; provider prices change, so check each pricing page before committing.
USD→INR at an assumed ₹85.

## Today: demo on free tiers — ₹0 per month

| Item | Plan | Monthly cost |
| --- | --- | --- |
| Neon Postgres | Free | ₹0 |
| Render API | Free (sleeps when idle) | ₹0 |
| Vercel frontend | Hobby (non-commercial only) | ₹0 |
| Gemini API | Free quota (sample data only) | ₹0 |
| OpenStreetMap, openFDA | Public APIs within usage policies | ₹0 |
| GitHub Actions cron | Free minutes (private repos have a monthly quota) | ₹0 |
| Domain (optional) | e.g. a .in domain | roughly ₹70–100 per month equivalent |

## Services that need payment

Google Places (ratings; billing account required), Gemini paid tier / Claude / OpenAI (needed for real patient data),
Vercel Pro (commercial use), Render paid instance (no cold starts), Neon Launch (above 1 GB or longer restore),
email beyond free SMTP quotas, an SMS/WhatsApp gateway (not built), penetration test, legal review.

## First paid step: ~1,000 users, real data (estimate)

| Item | Basis | Estimate per month |
| --- | --- | --- |
| AI (Gemini 2.5 Flash-Lite, paid) | ~7,800 input + ~2,500 output tokens per analysis at $0.10 / $0.40 per million tokens ≈ $0.0018 per analysis; 3,000 analyses | ≈ $5.5 (≈ ₹470) |
| AI (a stronger model, e.g. Gemini Flash, Claude or GPT) | 5–20× the above, depending on model | ≈ ₹2,500–10,000 |
| Neon Launch | ~60 CU-hours × $0.106 + 5 GB × $0.35 | ≈ $8 (≈ ₹700) |
| Render paid web instance | smallest always-on instance | check render.com/pricing |
| Vercel Pro | per member | check vercel.com/pricing |
| Google Places (optional) | per request beyond Google's monthly credit | check Google Maps Platform pricing |
| Error tracking, email | free developer tiers usually enough at this size | ₹0–1,000 |

Rule of thumb: infrastructure stays small; **AI model choice and doctor-data licences are the main variable costs**.
