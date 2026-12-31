# Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| First request takes ~1 minute | Render free service waking from sleep | Expected on free tier; upgrade to an always-on instance |
| "Can't reach the server" in the app | Wrong backend host in `vercel.json`, or API down | Check `https://<api>/api/ready`; fix the rewrite and redeploy |
| Login works, then sign-out on refresh | Refresh cookie not sent | Use the Vercel `/api` rewrite (same origin); `COOKIE_SAMESITE=lax`; check `FRONTEND_ORIGINS` |
| 403 "Origin not allowed" | Frontend URL not in `FRONTEND_ORIGINS` | Add the exact origin (scheme + host), redeploy |
| "AI provider not configured" | Key missing or wrong provider name | Set `AI_PROVIDER` and the matching key; `/api/config` shows `ai.configured` |
| Analysis fails "rate limit reached" | Gemini free quota exhausted | Wait, or enable billing / switch provider |
| Doctor search: "directory is busy" | Overpass overloaded or rate-limited | Retry later; results are cached 24 h; consider a self-hosted instance (SCALING.md) |
| No ratings or fees on listings | OSM has none | Enable Google Places for ratings; fees appear only for verified listings |
| Documents unreadable after redeploy | `DOCUMENT_ENCRYPTION_KEY` changed | Restore the original key from your backup |
| Writes failing on Neon | 1 GB free storage reached | Delete old data or upgrade |
| Reminders not sent | Cron secrets missing, or SMTP not configured | Check the Actions run log; set `SMTP_*`; reminders still show in the dashboard |
| 429 errors for many users at once | Rate-limit storage per process behind several instances | Point slowapi storage at Redis (SCALING.md) |
| Push notifications don't arrive | VAPID keys missing or browser permission denied | Set VAPID keys; user re-enables in Profile |
