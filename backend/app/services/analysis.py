"""The analysis pipeline: extract → user verifies → explain with references → red flags → next steps."""
import json
import re
from datetime import date, datetime, timedelta, timezone

from pydantic import ValidationError
from sqlalchemy.orm import Session

from ..ai import redflags
from ..ai.prompts import EXPLANATION_SYSTEM, EXPLANATION_USER, EXTRACTION_SYSTEM, EXTRACTION_USER
from ..ai.providers import Attachment, LLMProvider, ProviderError, get_provider
from ..ai.references import fetch_reference
from ..ai.safety import DISCLAIMER, detect_injection, enforce_explanation_safety
from ..ai.schemas import Explanation, ExtractedMedicine, Extraction, Field_, UnclearItem
from ..models import Analysis, Document, User
from .files import ocr_text
from .storage import load_document

LOW_CONFIDENCE = 0.6

SPECIALTY_KEYWORDS = [
    ("Endocrinologist", r"diabet|hba1c|thyroid|tsh|insulin|metformin|glimepiride"),
    ("Cardiologist", r"hypertens|\bbp\b|ecg|echo|cholesterol|lipid|angina|cardiac|atorvastatin|amlodipine"),
    ("Dermatologist", r"skin|derma|rash|acne|eczema|psoria|fungal"),
    ("Ophthalmologist", r"\beye|vision|cataract|glaucoma|conjunctiv"),
    ("Dentist", r"tooth|teeth|dental|gum|root canal"),
    ("Orthopaedic", r"fracture|joint|knee|back pain|spine|x-?ray|arthrit|sprain"),
    ("Neurologist", r"migraine|seizure|epilep|headache|neuropath|vertigo"),
    ("Gastroenterologist", r"gastr|acidity|ulcer|liver|endoscop|ibs|hepat"),
]


def extraction_schema_text() -> str:
    return json.dumps(Extraction.model_json_schema(), separators=(",", ":"))


def explanation_schema_text() -> str:
    return json.dumps(Explanation.model_json_schema(), separators=(",", ":"))


# ---------- Step 1: extraction ----------

MED_LINE = re.compile(r"^\s*(?:\d+[.)]\s*)?(tab|tablet|cap|capsule|syp|syrup|inj|injection|t\.|c\.)\s*\.?\s+(.+)$", re.I)


def ocr_only_extraction(text: str) -> Extraction:
    """Safe fallback when no AI provider is configured: lists candidate medicine lines from OCR, all low-confidence."""
    meds = []
    for line in text.splitlines():
        m = MED_LINE.match(line)
        if m:
            meds.append(ExtractedMedicine(name=Field_(value=f"{m.group(1).title()} {m.group(2).strip()}"[:120], confidence=0.3)))
    return Extraction(
        document_type="prescription" if meds else "unreadable",
        medicines=meds[:15],
        unclear_items=[UnclearItem(item="Whole document",
                                   reason="AI reading is not configured on this server; these lines come from basic OCR "
                                          "only. Check every value against your prescription.")],
        overall_confidence=0.3 if meds else 0.0,
    )


def add_quality_flags(ex: Extraction) -> Extraction:
    """Adds unclear-item entries the model may have missed (missing dose/duration, low confidence)."""
    existing = {u.item.lower() for u in ex.unclear_items}
    for i, med in enumerate(ex.medicines, start=1):
        label = med.name.value or f"Medicine {i}"
        checks = [
            (not med.name.value or med.name.confidence < LOW_CONFIDENCE, f"{label}: name", "The medicine name may be illegible."),
            (not med.dosage_as_written.value and not med.frequency_as_written.value, f"{label}: dosage",
             "No dose or frequency is written. Ask your doctor; do not guess."),
            (not med.duration_as_written.value, f"{label}: duration", "No duration is written. Ask your doctor how long to take it."),
            (bool(med.dosage_as_written.value) and med.dosage_as_written.confidence < LOW_CONFIDENCE, f"{label}: dosage reading",
             "The dose was hard to read. Confirm it with your doctor or pharmacist."),
        ]
        for cond, item, reason in checks:
            if cond and item.lower() not in existing:
                ex.unclear_items.append(UnclearItem(item=item, reason=reason))
                existing.add(item.lower())
    return ex


def mark_user_confirmed(ex: Extraction) -> Extraction:
    """The user checked every value against their document: confirmed values are no longer 'uncertain readings'.
    Reading-related notes are cleared; missing dose/duration is re-flagged by add_quality_flags."""
    def confirm(obj):
        if isinstance(obj, Field_):
            if obj.value:
                obj.confidence = 1.0
        elif isinstance(obj, list):
            for x in obj:
                confirm(x)
        elif hasattr(obj, "model_fields"):
            for name in type(obj).model_fields:
                confirm(getattr(obj, name))
    confirm(ex)
    for f in ex.lab_findings:
        f.confidence = 1.0
    ex.unclear_items = []
    ex.overall_confidence = 1.0
    return ex


def run_extraction(db: Session, analysis: Analysis, provider: LLMProvider | None = None) -> Analysis:
    doc: Document = analysis.document
    analysis.status = "extracting"
    db.commit()
    data = load_document(doc)
    text = ocr_text(data, doc.mime_type)
    injection = detect_injection(text)
    provider = provider if provider is not None else get_provider()
    warnings: list[str] = []
    if injection:
        warnings.append("This document contains text that looks like instructions to an AI. It was treated as data only.")

    if provider is None:
        extraction = ocr_only_extraction(text)
        analysis.provider, analysis.model = "ocr-fallback", "tesseract"
        warnings.append("AI provider not configured: showing basic OCR results only.")
    else:
        kind = "lab report" if doc.kind == "report" else "prescription"
        attachments = [Attachment(data, doc.mime_type)]
        if doc.mime_type == "application/pdf" and not provider.supports_pdf:
            # e.g. open-source models behind an OpenAI-compatible API: send the PDF's text layer only.
            attachments = []
            warnings.append("This AI model cannot open PDFs directly, so only the PDF's text was read. Scanned PDFs need a photo instead.")
        try:
            raw = provider.generate_json(
                EXTRACTION_SYSTEM.format(schema=extraction_schema_text()),
                EXTRACTION_USER.format(kind=kind, ocr_text=text[:6000] or "(no OCR text available)"),
                attachments,
            )
            extraction = Extraction.model_validate(raw)
        except (ProviderError, ValidationError) as exc:
            analysis.status, analysis.error = "failed", f"Could not read the document: {str(exc)[:200]}"
            doc.status = "failed"
            db.commit()
            return analysis
        analysis.provider, analysis.model = provider.name, provider.model

    extraction = add_quality_flags(extraction)
    payload = extraction.model_dump()
    payload["_warnings"] = warnings
    payload["_injection_suspected"] = injection
    analysis.extracted = payload
    analysis.overall_confidence = extraction.overall_confidence
    if extraction.document_type in ("not_medical", "unreadable") and not extraction.medicines and not extraction.lab_findings:
        analysis.status = "failed"
        analysis.error = ("This does not look like a readable prescription or medical report. "
                          "Try a sharper, well-lit photo of the whole page.")
        doc.status = "failed"
    else:
        analysis.status = "awaiting_verification"
        doc.status = "extracted"
    db.commit()
    return analysis


# ---------- Step 2/3: explanation, red flags, next steps ----------

def _suggest_specialty(ex: Extraction, age: int | None) -> str:
    blob = " ".join(filter(None, [ex.diagnosis_as_written.value, ex.clinical_notes_as_written.value, " ".join(ex.tests_recommended),
                                  " ".join(m.name.value or "" for m in ex.medicines),
                                  " ".join(m.generic_name.value or "" for m in ex.medicines),
                                  " ".join(f.test for f in ex.lab_findings)])).lower()
    if age is not None and age < 14:
        return "Paediatrician"
    for specialty, pattern in SPECIALTY_KEYWORDS:
        if re.search(pattern, blob):
            return specialty
    return "General Physician"


def _parse_iso(d: str | None) -> date | None:
    try:
        return date.fromisoformat(d) if d else None
    except ValueError:
        return None


def build_next_steps(ex: Extraction, explanation: Explanation | None, flags: list[redflags.RedFlag],
                     age: int | None) -> dict:
    rule_level = redflags.highest_level(flags)
    llm_level = explanation.suggested_urgency if explanation else "routine"
    # Emergency comes only from deterministic rules; the LLM can only raise urgency up to "urgent".
    candidates = [lvl for lvl in (rule_level, llm_level) if lvl]
    urgency = max(candidates, key=redflags.URGENCY_ORDER.get) if candidates else "routine"
    if ex.document_type == "lab_report" and not ex.medicines and urgency == "routine" and not flags:
        urgency = "informational" if llm_level == "informational" else "routine"

    unclear = [f"{u.item}: {u.reason}" for u in ex.unclear_items]
    follow_date = _parse_iso(ex.follow_up_date)
    today = date.today()
    follow_up = {
        "as_written": ex.follow_up_as_written.value,
        "date": follow_date.isoformat() if follow_date else None,
        "overdue": bool(follow_date and follow_date < today),
    }
    actions = {
        "emergency": ["Call 112 or go to the nearest emergency department now. Do not wait for an appointment."],
        "urgent": ["Contact your doctor today, or visit a clinic or hospital for prompt assessment."],
        "routine": ["Take your medicines exactly as your doctor wrote them.",
                    "Book the follow-up visit your doctor asked for, if any."],
        "informational": ["Keep this document for your records and share it with your doctor at your next visit."],
    }[urgency]

    return {
        "urgency": urgency,
        "urgency_reasons": [{"rule_id": f.rule_id, "label": f.label, "level": f.level, "action": f.action,
                             "evidence": f.evidence} for f in flags]
        + ([{"rule_id": "AI", "label": explanation.urgency_reason, "level": llm_level, "action": "",
             "evidence": "AI suggestion (not a clinical assessment)"}]
           if explanation and explanation.urgency_reason and llm_level == "urgent" else []),
        "actions": actions,
        "what_it_says": explanation.summary_simple if explanation else None,
        "what_to_understand": [q for q in (explanation.questions_to_ask_doctor if explanation else [])][:6],
        "follow_up": follow_up,
        "follow_up_consultation_suggested": bool(ex.follow_up_as_written.value or follow_date or urgency in ("urgent",)),
        "tests_to_schedule": ex.tests_recommended,
        "contact_doctor_for_clarification": bool(unclear),
        "clarification_items": unclear,
        "suggested_specialty": _suggest_specialty(ex, age),
        "rules_version": redflags.RULES_VERSION,
        "rules_status": redflags.RULES_STATUS,
    }


def _user_age(user: User) -> int | None:
    return date.today().year - user.birth_year if user.birth_year else None


def run_explanation(db: Session, analysis: Analysis, user: User, symptoms: list[str], symptom_text: str | None,
                    provider: LLMProvider | None = None) -> Analysis:
    verified = Extraction.model_validate(analysis.verified or analysis.extracted)
    analysis.status = "analysing"
    db.commit()

    references: list[dict] = []
    for med in verified.medicines:
        ingredient = med.generic_name.value or med.name.value
        if ingredient:
            ref = fetch_reference(db, ingredient)
            if ref and ref["id"] not in {r["id"] for r in references}:
                ref = {**ref, "for_medicine": med.name.value}
                references.append(ref)
    valid_ids = {r["id"] for r in references}

    provider = provider if provider is not None else get_provider()
    explanation: Explanation | None = None
    warnings: list[str] = []
    if provider is not None:
        doc_json = verified.model_dump_json(exclude={"overall_confidence"})
        ref_text = "\n\n".join(
            f"[source id={r['id']}] {r['title']} ({r['publisher']}) for {r.get('for_medicine')}\n"
            + "\n".join(f"{k}: {v}" for k, v in r["sections"].items())
            for r in references
        ) or "(no references found)"
        try:
            raw = provider.generate_json(EXPLANATION_SYSTEM.format(schema=explanation_schema_text()),
                                         EXPLANATION_USER.format(document_json=doc_json, references=ref_text))
            explanation = Explanation.model_validate(raw)
            explanation, warnings = enforce_explanation_safety(explanation, verified, valid_ids)
        except (ProviderError, ValidationError):
            explanation = None
            warnings.append("The AI explanation could not be generated. Showing your verified document and references only.")
    else:
        warnings.append("AI explanation is unavailable on this server (no API key configured). Showing references only.")

    allergies = ((user.health_profile or {}).get("allergies") or []) if user.health_profile else []
    flags = redflags.evaluate(verified, symptoms, symptom_text, allergies)

    # Medicine cards: dose fields always come from the user-verified document, never from the LLM.
    med_cards = []
    expl_by_name = {re.sub(r"[^a-z0-9]", "", m.name.lower()): m for m in (explanation.medicines if explanation else [])}
    for med in verified.medicines:
        key = re.sub(r"[^a-z0-9]", "", (med.name.value or "").lower())
        e = expl_by_name.get(key) or expl_by_name.get(re.sub(r"[^a-z0-9]", "", (med.generic_name.value or "").lower()))
        med_cards.append({
            "extracted": med.model_dump(),
            "ai": e.model_dump() if e else None,
            "references": [r for r in references if r.get("for_medicine") == med.name.value],
        })

    analysis.explanation = {
        "summary": explanation.summary_simple if explanation else None,
        "doctor_recommendations": explanation.doctor_recommendations_explained if explanation else None,
        "report_findings": explanation.report_findings_explained if explanation else None,
        "questions_to_ask_doctor": explanation.questions_to_ask_doctor if explanation else [],
        "uncertainty_note": explanation.uncertainty_note if explanation else None,
        "medicines": med_cards,
        "lab_findings": [f.model_dump() for f in verified.lab_findings],
        "references": references,
        "safety_warnings": warnings,
        "disclaimer": DISCLAIMER,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "provider": analysis.provider,
    }
    analysis.next_steps = build_next_steps(verified, explanation, flags, _user_age(user))
    analysis.urgency = analysis.next_steps["urgency"]
    analysis.status = "complete"
    analysis.document.status = "analysed"
    db.commit()
    return analysis


def proposed_reminders(analysis: Analysis) -> list[dict]:
    """Reminder suggestions the user can accept (follow-up date, tests). Never auto-created without consent."""
    out = []
    ns = analysis.next_steps or {}
    fu = (ns.get("follow_up") or {}).get("date")
    if fu and not ns["follow_up"].get("overdue"):
        due = datetime.fromisoformat(fu).replace(hour=9, tzinfo=timezone.utc) - timedelta(days=1)
        out.append({"kind": "follow_up", "title": "Follow-up visit requested by your doctor", "due_at": due.isoformat()})
    for test in ns.get("tests_to_schedule") or []:
        out.append({"kind": "test", "title": f"Schedule test: {test}",
                    "due_at": (datetime.now(timezone.utc) + timedelta(days=2)).replace(hour=9, minute=0).isoformat()})
    return out
