# Administrator guide

## Create an admin
`ADMIN_PASSWORD='a-long-password' python -m app.cli create-admin you@example.com` (run where `DATABASE_URL` points to
production, e.g. Render Shell). Sign in normally; an **Admin** link appears in the header.

## Admin page
- **Usage**: counts of users, documents, analyses by status and urgency, appointments.
- **Verify a doctor**: open the listing in Find doctors and copy its id from the URL (`?id=osm:node/123`). Check the
  registration on the NMC Indian Medical Register or the state council register, then fill the form with the
  registration number, council, and an evidence note (where and when you checked). Fee and booking URL only if the
  clinic stated them. The listing then shows "Verified registration" and ranks first. Remove a verification with
  `DELETE /api/admin/doctor-verifications/{id}`.
- **Red-flag rules**: the current version and status. Changes are code changes (`backend/app/ai/redflags.py`) that
  need medical-director sign-off (SAFETY.md).
- **Audit log**: latest security events. Logs never contain medical content.

## Routine operations
- Reminders and retention run from GitHub Actions (`.github/workflows/cron.yml`); check its run history weekly.
- Rotate `JWT_SECRET` to sign everyone out. **Never rotate `DOCUMENT_ENCRYPTION_KEY` without a re-encryption
  migration**: old documents would become unreadable.
- Switch AI provider: set `AI_PROVIDER` and that provider's key, redeploy. `/api/config` shows what is active.
- Data requests: users can export or delete their own data from Privacy. For a grievance, find the user by email in
  the database and act within the DPDP timelines; record it.
