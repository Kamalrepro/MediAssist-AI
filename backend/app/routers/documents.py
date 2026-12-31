"""Upload, list, view and delete medical documents; run and verify AI analysis."""
import logging
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from ..ai.providers import LLMProvider, get_provider
from ..ai.schemas import Extraction
from ..config import get_settings
from ..db import SessionLocal, get_db
from ..models import Analysis, Document, Reminder, User
from ..security import audit, get_current_user, limiter
from ..services import analysis as pipeline
from ..services.files import UploadRejected, safe_filename, validate_upload
from ..services.storage import delete_document_data, load_document, save_document
from .users import has_consent

router = APIRouter(tags=["documents"])
log = logging.getLogger("mediassist.documents")
settings = get_settings()


def provider_dep() -> LLMProvider | None:
    """Overridable in tests. None = no key configured → OCR-only fallback."""
    return get_provider()


def _doc_out(d: Document) -> dict:
    return {"id": d.id, "kind": d.kind, "filename": d.filename, "mime_type": d.mime_type, "size_bytes": d.size_bytes,
            "status": d.status, "uploaded_at": d.created_at.isoformat()}


def _analysis_out(a: Analysis) -> dict:
    extracted = dict(a.extracted or {})
    warnings = extracted.pop("_warnings", [])
    injection = extracted.pop("_injection_suspected", False)
    return {"id": a.id, "document_id": a.document_id, "status": a.status, "error": a.error, "provider": a.provider,
            "model": a.model, "overall_confidence": a.overall_confidence, "extracted": extracted or None,
            "verified": a.verified, "explanation": a.explanation, "next_steps": a.next_steps, "urgency": a.urgency,
            "warnings": warnings, "injection_suspected": injection, "document": _doc_out(a.document),
            "proposed_reminders": pipeline.proposed_reminders(a) if a.status == "complete" else [],
            "created_at": a.created_at.isoformat()}


def _own_document(db: Session, user: User, doc_id: str) -> Document:
    doc = db.get(Document, doc_id)
    if not doc or doc.user_id != user.id:
        raise HTTPException(404, "Document not found")
    return doc


def _own_analysis(db: Session, user: User, analysis_id: str) -> Analysis:
    a = db.get(Analysis, analysis_id)
    if not a or a.user_id != user.id:
        raise HTTPException(404, "Analysis not found")
    return a


def extraction_job(analysis_id: str, provider: LLMProvider | None) -> None:
    db = SessionLocal()
    try:
        a = db.get(Analysis, analysis_id)
        if a:
            pipeline.run_extraction(db, a, provider)
    except Exception:  # never leave an analysis stuck in "extracting"
        log.exception("extraction job failed")
        a = db.get(Analysis, analysis_id)
        if a:
            a.status, a.error = "failed", "Something went wrong while reading the document. Please try again."
            db.commit()
    finally:
        db.close()


@router.post("/documents", status_code=201)
@limiter.limit(lambda: settings.rate_limit_upload)
async def upload_document(
    request: Request,
    background: BackgroundTasks,
    file: UploadFile = File(...),
    kind: Literal["prescription", "report"] = Form("prescription"),
    synthetic_ack: bool = Form(False),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    provider: LLMProvider | None = Depends(provider_dep),
):
    if not has_consent(db, user.id, "health_data_processing"):
        raise HTTPException(403, "Consent to store health documents is required")
    if settings.demo_mode and not synthetic_ack:
        raise HTTPException(422, "This is a demo server. Confirm the document is a sample, not a real patient's record.")
    data = await file.read(settings.max_upload_mb * 1024 * 1024 + 1)
    try:
        clean, mime, digest = validate_upload(data, file.filename)
    except UploadRejected as exc:
        audit(db, request, user.id, "document.rejected", meta={"reason": str(exc)})
        db.commit()
        raise HTTPException(415 if "accepted" in str(exc) else 422, str(exc))

    dup = db.query(Document).filter(Document.user_id == user.id, Document.sha256 == digest).first()
    if dup:
        raise HTTPException(409, {"message": "You have already uploaded this file.", "document_id": dup.id})

    doc = Document(user_id=user.id, kind=kind, filename=safe_filename(file.filename), mime_type=mime,
                   size_bytes=len(clean), sha256=digest)
    save_document(doc, clean)
    db.add(doc)
    db.flush()
    run_ai = has_consent(db, user.id, "ai_processing")
    analysis = Analysis(document_id=doc.id, user_id=user.id, status="pending" if run_ai else "needs_ai_consent")
    db.add(analysis)
    audit(db, request, user.id, "document.upload", "document", doc.id, {"kind": kind, "bytes": len(clean)})
    db.commit()
    if run_ai:
        background.add_task(extraction_job, analysis.id, provider)
    return {"document": _doc_out(doc), "analysis_id": analysis.id, "analysis_status": analysis.status}


@router.get("/documents")
def list_documents(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    docs = db.query(Document).filter(Document.user_id == user.id).order_by(Document.created_at.desc()).all()
    out = []
    for d in docs:
        latest = max(d.analyses, key=lambda a: a.created_at) if d.analyses else None
        out.append({**_doc_out(d), "analysis_id": latest.id if latest else None,
                    "urgency": latest.urgency if latest else None})
    return out


@router.get("/documents/{doc_id}/file")
def download_document(doc_id: str, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = _own_document(db, user, doc_id)
    audit(db, request, user.id, "document.view", "document", doc.id)
    db.commit()
    return Response(load_document(doc), media_type=doc.mime_type,
                    headers={"Content-Disposition": f'inline; filename="{doc.filename}"', "Cache-Control": "no-store"})


@router.delete("/documents/{doc_id}", status_code=204)
def delete_document(doc_id: str, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = _own_document(db, user, doc_id)
    delete_document_data(doc)
    db.query(Reminder).filter(Reminder.analysis_id.in_([a.id for a in doc.analyses])).delete(synchronize_session=False)
    db.delete(doc)
    audit(db, request, user.id, "document.delete", "document", doc_id)
    db.commit()
    return Response(status_code=204)


@router.post("/documents/{doc_id}/analyses", status_code=202)
@limiter.limit("30/hour")
def reanalyse(doc_id: str, request: Request, background: BackgroundTasks, user: User = Depends(get_current_user),
              db: Session = Depends(get_db), provider: LLMProvider | None = Depends(provider_dep)):
    doc = _own_document(db, user, doc_id)
    if not has_consent(db, user.id, "ai_processing"):
        raise HTTPException(403, "Turn on consent for AI processing in Privacy settings first")
    a = Analysis(document_id=doc.id, user_id=user.id, status="pending")
    db.add(a)
    db.commit()
    background.add_task(extraction_job, a.id, provider)
    return {"analysis_id": a.id, "status": a.status}


@router.get("/analyses/{analysis_id}")
def get_analysis(analysis_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _analysis_out(_own_analysis(db, user, analysis_id))


class VerifyIn(BaseModel):
    extraction: dict
    confirmed: bool = Field(..., description="User confirms the values match their document")


@router.put("/analyses/{analysis_id}/verify")
def verify_extraction(analysis_id: str, body: VerifyIn, request: Request, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    a = _own_analysis(db, user, analysis_id)
    if a.status not in ("awaiting_verification", "complete"):
        raise HTTPException(409, f"Analysis is {a.status}; it cannot be verified now")
    if not body.confirmed:
        raise HTTPException(422, "Please confirm the details match your document")
    try:
        verified = Extraction.model_validate(body.extraction)
    except ValidationError as exc:
        raise HTTPException(422, f"Invalid extraction: {exc.errors()[0]['msg']}")
    a.verified = pipeline.add_quality_flags(pipeline.mark_user_confirmed(verified)).model_dump()
    a.status = "awaiting_verification"  # stays until explanation runs
    audit(db, request, user.id, "analysis.verify", "analysis", a.id)
    db.commit()
    return _analysis_out(a)


class ExplainIn(BaseModel):
    symptoms: list[str] = Field(default_factory=list, max_length=20)
    symptom_text: str | None = Field(None, max_length=1000)


@router.post("/analyses/{analysis_id}/explain")
@limiter.limit("30/hour")
def explain(analysis_id: str, body: ExplainIn, request: Request, user: User = Depends(get_current_user),
            db: Session = Depends(get_db), provider: LLMProvider | None = Depends(provider_dep)):
    a = _own_analysis(db, user, analysis_id)
    if not a.verified:
        raise HTTPException(409, "Please review and confirm the extracted details first")
    pipeline.run_explanation(db, a, user, body.symptoms, body.symptom_text, provider)
    audit(db, request, user.id, "analysis.explain", "analysis", a.id, {"urgency": a.urgency})
    db.commit()
    return _analysis_out(a)
