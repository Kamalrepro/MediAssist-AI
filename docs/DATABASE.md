# Database schema

PostgreSQL 14+ via SQLAlchemy 2; migrations in `backend/alembic/versions` (`alembic upgrade head`).
Primary keys are UUID strings. Columns marked **enc** hold Fernet-encrypted bytes (application-level encryption, on
top of the provider's disk encryption); the key is `DOCUMENT_ENCRYPTION_KEY`.

| Table | Purpose | Key columns |
| --- | --- | --- |
| users | Accounts | email (unique), password_hash (bcrypt), google_sub, role (patient/admin), birth_year, gender, city, preferred_language, **health_profile (enc)** |
| consents | Append-only consent log (DPDP record) | user_id, purpose, granted, notice_version, created_at |
| refresh_tokens | Rotating sessions | user_id, token_hash (SHA-256), expires_at, revoked_at |
| documents | Uploaded files | user_id, kind, filename, mime_type, size_bytes, sha256 (index with user_id, duplicate check), **encrypted_blob**, storage_key, status |
| analyses | One reading/explanation of a document | document_id, user_id, status, provider, model, **extracted (enc)**, **verified (enc)**, **explanation (enc)**, **next_steps (enc)**, urgency, overall_confidence, error |
| saved_doctors | Bookmarks | user_id, provider, provider_ref (unique per user), snapshot JSON |
| doctor_verifications | Registrations checked by an admin | provider, provider_ref (unique), registration_number, council, qualifications, consultation_fee_inr, booking_url, evidence_note, verified_by |
| appointments | Bookings the user arranged | user_id, provider_ref, doctor_snapshot, appointment_date (index), appointment_time, consult_type, booking_channel, verified_by_provider, status |
| reminders | Follow-up, test and appointment reminders | user_id, kind, title, due_at + sent_at (index), channels, analysis_id, appointment_id |
| push_subscriptions | Web Push endpoints | user_id, endpoint (unique), p256dh, auth |
| cache_entries | Cache for OSM and openFDA lookups | key, namespace, payload JSON, fetched_at |
| audit_logs | Security audit trail (no medical content) | user_id (not a FK, survives deletion), action (index), resource_type, resource_id, ip, meta, created_at (index) |

All user-owned tables cascade on user deletion (`ON DELETE CASCADE`), which implements account erasure.
Reminder dispatch uses the `(due_at, sent_at)` index; dashboards use the `user_id` indexes.
