"""Structured shapes for AI extraction and explanation. Everything the LLM returns is validated against these."""
from typing import Literal

from pydantic import BaseModel, Field, field_validator


def _clip(v: float | None) -> float:
    if v is None:
        return 0.0
    try:
        return max(0.0, min(1.0, float(v)))
    except (TypeError, ValueError):
        return 0.0


class Field_(BaseModel):
    """A value read from the document, with the reader's confidence. `value` is copied as written, never inferred."""

    value: str | None = None
    confidence: float = 0.0

    _c = field_validator("confidence", mode="before")(lambda cls, v: _clip(v))


class PersonInfo(BaseModel):
    name: Field_ = Field_()
    age: Field_ = Field_()
    gender: Field_ = Field_()


class DoctorInfo(BaseModel):
    name: Field_ = Field_()
    qualifications: Field_ = Field_()
    registration_number: Field_ = Field_()
    clinic: Field_ = Field_()
    contact: Field_ = Field_()


class ExtractedMedicine(BaseModel):
    name: Field_
    strength: Field_ = Field_()
    dosage_as_written: Field_ = Field_()
    frequency_as_written: Field_ = Field_()
    duration_as_written: Field_ = Field_()
    route: Field_ = Field_()
    instructions_as_written: Field_ = Field_()
    # Generic/active ingredient as printed or a well-known brand mapping; flagged as inferred when not printed.
    generic_name: Field_ = Field_()
    generic_name_inferred: bool = False


class LabFinding(BaseModel):
    test: str
    value: str | None = None
    unit: str | None = None
    reference_range: str | None = None
    flag_as_printed: str | None = None  # e.g. "H", "L", "High" — only if printed on the report
    confidence: float = 0.0

    _c = field_validator("confidence", mode="before")(lambda cls, v: _clip(v))


class UnclearItem(BaseModel):
    item: str
    reason: str


class Extraction(BaseModel):
    document_type: Literal["prescription", "lab_report", "other_medical", "not_medical", "unreadable"] = "unreadable"
    handwritten: bool = False
    language: str | None = None
    document_date: Field_ = Field_()
    patient: PersonInfo = PersonInfo()
    doctor: DoctorInfo = DoctorInfo()
    medicines: list[ExtractedMedicine] = []
    diagnosis_as_written: Field_ = Field_()
    clinical_notes_as_written: Field_ = Field_()
    tests_recommended: list[str] = []
    follow_up_as_written: Field_ = Field_()
    follow_up_date: str | None = None  # ISO date only if an explicit date/interval is written
    lab_findings: list[LabFinding] = []
    unclear_items: list[UnclearItem] = []
    overall_confidence: float = 0.0

    _c = field_validator("overall_confidence", mode="before")(lambda cls, v: _clip(v))


class MedicineExplanation(BaseModel):
    name: str
    purpose_general: str | None = None
    precautions: list[str] = []
    common_side_effects: list[str] = []
    interaction_flags: list[str] = []  # always "for pharmacist/doctor review", never a safety verdict
    source_ids: list[str] = []
    uncertainty: str | None = None


class Explanation(BaseModel):
    summary_simple: str = ""
    medicines: list[MedicineExplanation] = []
    doctor_recommendations_explained: str | None = None
    report_findings_explained: str | None = None
    questions_to_ask_doctor: list[str] = []
    suggested_urgency: Literal["urgent", "routine", "informational"] = "routine"
    urgency_reason: str | None = None
    uncertainty_note: str | None = None
