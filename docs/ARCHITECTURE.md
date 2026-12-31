# Architecture

A **modular monolith**: one FastAPI service with clear module boundaries, one PostgreSQL database, and a static
Next.js frontend. There are no microservices; nothing at this scale justifies the extra operations work. Modules are
split so the AI pipeline or the doctor directory could become separate services later.

```mermaid
flowchart LR
  U[Browser / installed PWA] -->|HTTPS| V[Vercel: static Next.js]
  V -->|/api rewrite, same-origin cookies| A[FastAPI on Render]
  A --> DB[(Neon PostgreSQL<br/>encrypted documents + data)]
  A -->|vision + JSON| AI[LLM provider<br/>Gemini / Claude / OpenAI / open-source]
  A --> FDA[openFDA drug labels<br/>references, cached]
  A --> OSM[OpenStreetMap Overpass<br/>doctor listings, cached 24 h]
  A -. optional .-> GP[Google Places<br/>ratings]
  A -. optional .-> SMTP[Email SMTP]
  A -. optional .-> PUSH[Web Push]
  GH[GitHub Actions cron] -->|every 15 min| A
```

## Request path

The browser only ever talks to its own origin. `vercel.json` rewrites `/api/*` to the backend, so the refresh-token
cookie is first-party (works in Safari and with third-party cookies blocked) and CORS is not needed in production.

## Analysis pipeline (backend/app/services/analysis.py)

1. **Upload** (`services/files.py`): size limit, content sniffing (not file extensions), image decode and re-encode
   (strips EXIF/GPS and hidden payloads), PDF active-content block (JavaScript, launch actions, embedded files),
   optional ClamAV scan, duplicate check by SHA-256, Fernet encryption, stored in Postgres.
2. **Extraction** (background task): Tesseract OCR text plus the image go to the configured vision LLM. The OCR text
   is wrapped in `<ocr_data>` tags as untrusted data. Output is validated against a Pydantic schema; every value carries
   a confidence. Prompt-injection patterns in the document are detected and flagged. No API key → OCR-only fallback,
   clearly labelled.
3. **Verification**: the person checks and corrects every value. Confirmed values become the source of truth.
4. **Explanation**: medicine references are retrieved from openFDA labels (Indian INN names mapped to US names) and
   passed to the LLM with source ids. Output guards (`ai/safety.py`) then remove any medicine not on the verified
   document, drop side effects without a valid source id, and strip sentences that advise stopping, changing or
   starting medicines, or that state a diagnosis. **Dose, frequency and duration shown to the user always come from
   the verified document, never from the LLM.**
5. **Red flags** (`ai/redflags.py`): deterministic rules on reported symptoms, document text, critical lab values and
   allergy matches. Only these rules can produce "emergency"; the LLM's schema cannot express it.
6. **Next steps**: urgency, actions, follow-up, tests to schedule, items to clarify with the doctor, and a suggested
   specialty for doctor search.

## Why no vector database

Retrieval is by exact active-ingredient lookup against an authoritative label database. For drug names, exact
lookup is more reliable than semantic similarity, and it gives a citable source per medicine. Embeddings become
worthwhile when a curated corpus of clinical guidelines is added (see SCALING.md); pgvector in the same Postgres would
be the first step.

## Doctor directory (backend/app/doctors)

`DoctorProvider` interface → `OSMProvider` (default, free), `GooglePlacesProvider` (ratings, needs key). Results are
de-duplicated, overlaid with **admin verifications** (registration checked by a person against the NMC Indian Medical
Register, which has no public API), filtered and ranked: verified first, Bayesian rating quality, review count, live
availability, distance. Every field says where it came from. No booking API is connected, so slots are never shown
as available; users book via the clinic's website or phone and record the appointment for reminders.

## Frontend

Next.js App Router, statically exported, so any static host works. Screens are plain React components that use two
small adapters, `lib/nav.tsx` and `lib/client.ts`. The demo build swaps them for hash navigation and an in-browser
API (`frontend/demo`), so the demo runs the same screens. Access tokens live in memory only; the refresh token is an
httpOnly cookie scoped to `/api/auth`.
