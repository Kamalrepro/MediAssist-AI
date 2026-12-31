# API

Interactive docs: `/api/docs` on the running backend. Machine-readable: [openapi.json](openapi.json).

Authentication: `Authorization: Bearer <access token>` (15 minutes). Refresh with `POST /api/auth/refresh` (httpOnly cookie + header `X-Requested-With: mediassist`).
Errors: JSON `{"detail": ...}`; validation errors add `errors: [{field, message}]`. Rate limits return 429.

| Method | Path | Summary |
| --- | --- | --- |
| POST | `/api/auth/register` | Register |
| POST | `/api/auth/login` | Login |
| POST | `/api/auth/google` | Google Login |
| POST | `/api/auth/refresh` | Refresh |
| POST | `/api/auth/logout` | Logout |
| GET | `/api/me` | Me |
| DELETE | `/api/me` | Delete Account |
| PATCH | `/api/me` | Update Me |
| PUT | `/api/me/health-profile` | Update Health |
| GET | `/api/me/consents` | Get Consents |
| POST | `/api/me/consents` | Set Consent |
| GET | `/api/me/export` | Export Data |
| GET | `/api/me/dashboard` | Dashboard |
| POST | `/api/me/push-subscriptions` | Add Push |
| GET | `/api/me/audit-log` | My Audit |
| GET | `/api/documents` | List Documents |
| POST | `/api/documents` | Upload Document |
| GET | `/api/documents/{doc_id}/file` | Download Document |
| DELETE | `/api/documents/{doc_id}` | Delete Document |
| POST | `/api/documents/{doc_id}/analyses` | Reanalyse |
| GET | `/api/analyses/{analysis_id}` | Get Analysis |
| PUT | `/api/analyses/{analysis_id}/verify` | Verify Extraction |
| POST | `/api/analyses/{analysis_id}/explain` | Explain |
| GET | `/api/doctors/specialties` | Specialties |
| GET | `/api/doctors/search` | Search |
| GET | `/api/doctors/listing/{doctor_id}` | Get Doctor |
| GET | `/api/doctors/slots/{doctor_id}` | Slots |
| GET | `/api/doctors/saved` | Saved |
| POST | `/api/doctors/saved/{doctor_id}` | Save |
| DELETE | `/api/doctors/saved/{saved_id}` | Unsave |
| GET | `/api/appointments` | List Appointments |
| POST | `/api/appointments` | Create |
| PATCH | `/api/appointments/{appt_id}` | Reschedule |
| POST | `/api/appointments/{appt_id}/cancel` | Cancel |
| GET | `/api/reminders` | List Reminders |
| POST | `/api/reminders` | Create Reminder |
| DELETE | `/api/reminders/{reminder_id}` | Delete Reminder |
| GET | `/api/admin/stats` | Stats |
| GET | `/api/admin/audit-logs` | Audit Logs |
| POST | `/api/admin/doctor-verifications` | Verify Doctor |
| DELETE | `/api/admin/doctor-verifications/{doctor_id}` | Unverify |
| GET | `/api/admin/red-flag-rules` | Rules |
| GET | `/api/health` | Health |
| GET | `/api/ready` | Ready |
| GET | `/api/config` | Public Config |
Cron endpoints (`/api/internal/cron/*`) are hidden from the schema and need the `X-Cron-Secret` header.
