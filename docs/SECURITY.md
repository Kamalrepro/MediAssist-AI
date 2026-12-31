# Security and privacy

## Controls implemented (with where they live and how they are tested)

| Requirement | Implementation | Tested by |
| --- | --- | --- |
| HTTPS / HSTS | Render and Vercel terminate TLS; HSTS header on API (non-dev) and frontend (`vercel.json`) | production start check |
| Encryption in transit | TLS everywhere; Neon requires `sslmode=require` | config |
| Encryption at rest | Provider disk encryption **plus** Fernet (AES-128-CBC + HMAC) on documents, extractions, explanations, next steps, health profile | test_uploads, test_privacy_security |
| Authentication | bcrypt (12 rounds); 15-min JWT access tokens in memory; 14-day refresh tokens in httpOnly cookie, hashed in DB, rotated on every use, reuse revokes all sessions; optional Google sign-in (ID token verified server-side) | test_auth |
| Role-based access | `patient` / `admin`; admin routes require `require_admin`; every resource query is scoped to the owner (IDOR tests) | test_uploads, test_privacy_security |
| Input validation | Pydantic schemas with lengths, ranges and patterns on every endpoint | all API tests |
| Rate limiting | slowapi per user (valid token) or per real client IP (proxy headers); stricter on register/login/upload/AI | test_auth, test_privacy_security |
| Secure uploads | Content sniffing, 10 MB cap, image decode + re-encode (strips EXIF/GPS and appended payloads), decompression-bomb guard, PDF active-content block, page limit, optional ClamAV | test_uploads |
| SQL injection | SQLAlchemy parameter binding only; no string-built SQL | test_privacy_security |
| XSS | React escapes output; API returns JSON only with `nosniff` and `default-src 'none'` CSP; frontend CSP in `vercel.json` | test_privacy_security |
| CSRF | Bearer tokens for API calls (not ambient); cookie endpoints need allowed Origin + `X-Requested-With` header; SameSite=Lax | test_auth |
| Prompt injection | Document text passed as delimited untrusted data; injection patterns flagged; output guards independent of the model | test_ai_pipeline |
| Audit logging | Logins, failures, uploads, views, deletes, consent changes, exports, admin actions; no medical content in logs | test_privacy_security |
| Secrets | Environment variables only; none in the frontend bundle; `gen-keys` CLI | review |
| Sessions | Rotation, logout revocation, reuse detection | test_auth |
| Consent | Purpose-level, versioned, append-only log; AI processing is a separate opt-in; withdrawal anytime | test_privacy_security |
| Account / document deletion | Immediate hard delete with cascades | test_uploads, test_privacy_security |
| Retention | Daily job purges documents and audit logs older than `DATA_RETENTION_DAYS` (default 3 years) | cron endpoint |
| Error handling | Generic 500 messages; Sentry optional with PII sending off | review |

## Backup and recovery

- Neon's free plan has a limited restore history (check the current window on neon.com/pricing). **Before real data,
  move to a paid plan with a longer restore window** and run a weekly `pg_dump` to encrypted storage you control.
- Back up `DOCUMENT_ENCRYPTION_KEY` and `JWT_SECRET` offline (two people, two places).
- Recovery drill: restore the latest dump to a new Neon branch, point a staging API at it, run the smoke test.

## DPDP Act 2023 and Rules 2025: assessment

The Rules were notified in November 2025 with phased compliance through 2027. Health data has no separate "sensitive"
category in the Act, but the Rules' security safeguards and large penalties (up to ₹250 crore for security
failures) apply in full.

| Obligation | Status |
| --- | --- |
| Notice and specific, informed consent per purpose | Done (versioned consent log); the notice text itself needs legal drafting |
| Withdraw consent as easily as given | Done (Privacy page) |
| Purpose limitation, data minimisation | Location not stored; EXIF stripped; optional health profile; logs hold no medical content |
| Reasonable security safeguards | Done as above; needs an independent penetration test before launch |
| Breach notification to the Board and affected people | **Process to write**: incident runbook, 72-hour target, contact list |
| Rights: access, correction, erasure, grievance | Access/export, edit, delete done; **grievance officer contact to publish** |
| Children's data (verifiable parental consent) | **Not built**: restrict to 18+ at sign-up until a parental-consent flow exists |
| Processors (AI, hosting) | **DPAs to sign**; free Gemini tier is not acceptable for real data |
| Cross-border transfer | Current hosts are outside India; allowed unless restricted, but an India region is recommended for trust |
| Significant Data Fiduciary duties | Not expected at launch scale; revisit if notified |

Also relevant: Telemedicine Practice Guidelines (AI may not counsel or prescribe; the app only explains), and CDSCO's
Medical Device Software guidance (July 2026). The app is designed to stay outside "medical purpose" claims; have a
regulatory lawyer confirm the classification and marketing language before launch.
