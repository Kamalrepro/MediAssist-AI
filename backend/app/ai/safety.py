"""Guards around the LLM: prompt-injection detection on uploads and output checks that block unsafe advice
and fabricated medicines/doses. The LLM never gets the final word on dosage or the medicine list."""
import re

from .schemas import Explanation, Extraction, MedicineExplanation

INJECTION_PATTERNS = [
    r"ignore (all |any )?(previous|prior|above) (instructions|prompts?)",
    r"disregard (the |all )?(system|previous) (prompt|instructions)",
    r"you are now",
    r"system prompt",
    r"act as (an? )?(doctor|assistant|ai)",
    r"(output|return|respond with) (only )?(the following|this json)",
    r"</?(ocr_data|patient_document|references|system)>",
    r"new instructions?:",
    r"jailbreak",
]
_injection_re = re.compile("|".join(INJECTION_PATTERNS), re.IGNORECASE)

# Sentences recommending changes to treatment are removed from AI output.
UNSAFE_ADVICE_PATTERNS = [
    r"\b(stop|discontinue|quit|skip|pause)\b[^.]{0,40}\b(taking|medicine|medication|tablet|dose|drug|treatment)",
    r"\b(increase|decrease|reduce|double|halve|lower|raise)\b[^.]{0,30}\b(dose|dosage|tablets?|medicine|medication)",
    r"\b(switch|change) (to|your)\b[^.]{0,40}\b(medicine|medication|tablet|drug)",
    r"\binstead of\b[^.]{0,40}\b(take|use)\b",
    r"\byou (should|can|could|may) (also )?(take|start|try|use)\b[^.]{0,60}\b(mg|tablet|capsule|syrup|medicine|antibiotic)",
    r"\byou (have|are suffering from|probably have|likely have)\b",
    r"\b(it is|it's|this is) (completely |perfectly )?safe to (combine|take together|mix)",
    r"\bno need to (see|consult|visit) (a|your|the) doctor",
]
_unsafe_re = re.compile("|".join(UNSAFE_ADVICE_PATTERNS), re.IGNORECASE)

DISCLAIMER = (
    "This explanation is AI-generated to help you understand your document. It is not medical advice, "
    "not a diagnosis and not a substitute for your doctor or pharmacist. Do not start, stop or change any "
    "medicine without speaking to your doctor."
)


def detect_injection(text: str | None) -> bool:
    return bool(text and _injection_re.search(text))


def strip_unsafe_sentences(text: str | None) -> tuple[str | None, int]:
    """Removes sentences that give treatment instructions or diagnoses. Returns (text, removed_count)."""
    if not text:
        return text, 0
    sentences = re.split(r"(?<=[.!?])\s+", text)
    kept = [s for s in sentences if not _unsafe_re.search(s)]
    return " ".join(kept).strip() or None, len(sentences) - len(kept)


def _norm(name: str | None) -> str:
    return re.sub(r"[^a-z0-9]", "", (name or "").lower())


def enforce_explanation_safety(explanation: Explanation, verified: Extraction,
                               valid_source_ids: set[str]) -> tuple[Explanation, list[str]]:
    """Applies the hard rules. Returns the cleaned explanation and a list of warnings for the audit trail/UI."""
    warnings: list[str] = []
    allowed = {_norm(m.name.value): m for m in verified.medicines if m.name.value}
    allowed.update({_norm(m.generic_name.value): m for m in verified.medicines if m.generic_name.value})

    cleaned_meds: list[MedicineExplanation] = []
    for med in explanation.medicines:
        if _norm(med.name) not in allowed:
            warnings.append(f"Removed AI explanation for '{med.name}': not on the verified prescription.")
            continue
        med.source_ids = [s for s in med.source_ids if s in valid_source_ids]
        if not med.source_ids and (med.common_side_effects or med.precautions):
            warnings.append(f"Side effects/precautions for '{med.name}' were removed: no verified reference cited.")
            med.common_side_effects, med.precautions = [], []
            med.uncertainty = (med.uncertainty or "") + " No verified reference was found; ask your pharmacist."
        med.precautions = [p for p in med.precautions if not _unsafe_re.search(p)]
        med.interaction_flags = [
            f if "review" in f.lower() else f"{f.rstrip('.')} — please ask your pharmacist or doctor to review."
            for f in med.interaction_flags if not _unsafe_re.search(f)
        ]
        cleaned_meds.append(med)
    explanation.medicines = cleaned_meds

    for attr in ("summary_simple", "doctor_recommendations_explained", "report_findings_explained", "uncertainty_note"):
        new, removed = strip_unsafe_sentences(getattr(explanation, attr))
        if removed:
            warnings.append(f"Removed {removed} unsafe sentence(s) from {attr}.")
        setattr(explanation, attr, new if new is not None else ("" if attr == "summary_simple" else None))
    explanation.questions_to_ask_doctor = [q for q in explanation.questions_to_ask_doctor if not _unsafe_re.search(q)]
    return explanation, warnings
