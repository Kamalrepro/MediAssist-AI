"""Deterministic red-flag escalation. Emergency classification never depends on the LLM.

RULES_STATUS documents clinical review. Every rule must be reviewed and signed off by the medical director
before real-patient use; until then the UI shows that the rules are a draft.
"""
import re
from dataclasses import dataclass

from .schemas import Extraction

RULES_VERSION = "0.1.0"
RULES_STATUS = "draft — pending sign-off by a registered medical practitioner (see docs/SAFETY.md)"

URGENCY_ORDER = {"informational": 0, "routine": 1, "urgent": 2, "emergency": 3}


@dataclass(frozen=True)
class SymptomRule:
    id: str
    level: str
    label: str
    patterns: tuple[str, ...]
    action: str


EMERGENCY_ACTION = "Call 112 (national emergency number) or go to the nearest hospital emergency department now."

# Symptoms the patient reports now (checklist or free text), plus terms written on the document.
SYMPTOM_RULES: tuple[SymptomRule, ...] = (
    SymptomRule("E01", "emergency", "Chest pain or pressure", (r"chest (pain|pressure|tightness)", r"heart attack"), EMERGENCY_ACTION),
    SymptomRule("E02", "emergency", "Severe difficulty breathing", (r"(difficulty|trouble|unable to) breath", r"breathless(ness)? at rest", r"can'?t breathe", r"shortness of breath"), EMERGENCY_ACTION),
    SymptomRule("E03", "emergency", "Stroke warning signs", (r"face (droop|drooping)", r"slurred speech", r"weakness (on )?one side", r"sudden (numbness|confusion)", r"\bstroke\b"), EMERGENCY_ACTION),
    SymptomRule("E04", "emergency", "Unconscious, fainting or seizure", (r"unconscious", r"fainted|fainting|collapse", r"seizure|convulsion|fits\b"), EMERGENCY_ACTION),
    SymptomRule("E05", "emergency", "Severe allergic reaction", (r"swelling of (the )?(face|lips|tongue|throat)", r"anaphyla", r"hives (all over|with breathing)"), EMERGENCY_ACTION),
    SymptomRule("E06", "emergency", "Heavy bleeding", (r"(heavy|severe|uncontrolled) bleeding", r"vomiting blood", r"coughing (up )?blood", r"blood in vomit"), EMERGENCY_ACTION),
    SymptomRule("E07", "emergency", "Thoughts of self-harm", (r"suicid", r"self[- ]harm", r"kill myself", r"end my life"),
                "Call 112 now, or Tele-MANAS 14416 (free, 24x7 mental health support in India). You are not alone."),
    SymptomRule("E08", "emergency", "Poisoning or overdose", (r"overdose", r"poison", r"took too many"), EMERGENCY_ACTION),
    SymptomRule("U01", "urgent", "High fever with stiff neck or confusion", (r"stiff neck", r"fever.*confus"),
                "Get a medical assessment today."),
    SymptomRule("U02", "urgent", "Black or bloody stools", (r"black (tarry )?stool", r"blood in (the )?stool"), "Get a medical assessment today."),
    SymptomRule("U03", "urgent", "Severe abdominal pain", (r"severe (abdominal|stomach|belly) pain",), "Get a medical assessment today."),
    SymptomRule("U04", "urgent", "Rash or swelling after starting a medicine", (r"rash after", r"new rash", r"swelling after (taking|starting)"),
                "Contact your doctor or pharmacist today before the next dose."),
)

SYMPTOM_CHECKLIST = [
    {"id": "chest_pain", "label": "Chest pain or pressure"},
    {"id": "breathing", "label": "Severe difficulty breathing"},
    {"id": "stroke", "label": "Face drooping, slurred speech or weakness on one side"},
    {"id": "unconscious", "label": "Fainting, unconsciousness or a seizure"},
    {"id": "allergy", "label": "Swelling of face, lips or throat"},
    {"id": "bleeding", "label": "Heavy bleeding or vomiting blood"},
    {"id": "self_harm", "label": "Thoughts of harming yourself"},
    {"id": "rash", "label": "New rash or swelling after starting a medicine"},
]
_CHECKLIST_TO_TEXT = {
    "chest_pain": "chest pain", "breathing": "difficulty breathing", "stroke": "slurred speech",
    "unconscious": "unconscious", "allergy": "swelling of the face", "bleeding": "heavy bleeding",
    "self_harm": "self-harm", "rash": "new rash",
}


@dataclass(frozen=True)
class LabRule:
    id: str
    level: str
    tests: tuple[str, ...]
    unit_hint: str
    low: float | None
    high: float | None
    label: str


# Critical lab values (draft thresholds, adult). Units must match or the rule does not fire.
LAB_RULES: tuple[LabRule, ...] = (
    LabRule("L01", "urgent", ("glucose", "blood sugar", "fbs", "rbs", "ppbs"), "mg/dl", 54, 400, "Blood glucose outside the critical range"),
    LabRule("L02", "urgent", ("potassium", "k+"), "mmol/l", 2.8, 6.2, "Potassium outside the critical range"),
    LabRule("L03", "urgent", ("sodium", "na+"), "mmol/l", 120, 160, "Sodium outside the critical range"),
    LabRule("L04", "urgent", ("haemoglobin", "hemoglobin", "hb"), "g/dl", 7.0, None, "Very low haemoglobin"),
    LabRule("L05", "urgent", ("platelet",), "", 20000, None, "Very low platelet count"),
)

# Allergy keyword → medicine name fragments in the same family (draft list).
ALLERGY_FAMILIES = {
    "penicillin": ("penicillin", "amoxicillin", "amoxycillin", "ampicillin", "cloxacillin", "augmentin", "piperacillin"),
    "sulfa": ("sulfamethoxazole", "cotrimoxazole", "septran", "bactrim", "sulfasalazine"),
    "nsaid": ("ibuprofen", "diclofenac", "naproxen", "aceclofenac", "aspirin", "ketorolac", "mefenamic"),
    "aspirin": ("aspirin", "ecosprin", "disprin"),
}


@dataclass
class RedFlag:
    rule_id: str
    level: str
    label: str
    action: str
    evidence: str


def _parse_number(value: str | None) -> float | None:
    if not value:
        return None
    m = re.search(r"-?\d+(?:[.,]\d+)?", value.replace(",", ""))
    return float(m.group(0)) if m else None


def evaluate(extraction: Extraction, symptoms: list[str] | None = None, symptom_text: str | None = None,
             allergies: list[str] | None = None) -> list[RedFlag]:
    flags: list[RedFlag] = []
    texts = [_CHECKLIST_TO_TEXT.get(s, s) for s in (symptoms or [])]
    if symptom_text:
        texts.append(symptom_text)
    doc_text = " ".join(filter(None, [extraction.diagnosis_as_written.value, extraction.clinical_notes_as_written.value]))
    for rule in SYMPTOM_RULES:
        for source, blob in (("reported symptoms", " | ".join(texts)), ("document", doc_text)):
            if blob and any(re.search(p, blob, re.IGNORECASE) for p in rule.patterns):
                # A condition written on an old prescription is history, not an active emergency: cap at urgent.
                level = rule.level if source == "reported symptoms" else min(rule.level, "urgent", key=URGENCY_ORDER.get)
                flags.append(RedFlag(rule.id, level, rule.label, rule.action if level == "emergency"
                                     else "Discuss this with a doctor promptly.", f"Matched in {source}"))
                break

    for finding in extraction.lab_findings:
        test = finding.test.lower()
        value = _parse_number(finding.value)
        unit = (finding.unit or "").lower().replace(" ", "")
        for rule in LAB_RULES:
            if value is None or not any(t in test for t in rule.tests):
                continue
            if rule.unit_hint and rule.unit_hint not in unit:
                continue
            if (rule.low is not None and value < rule.low) or (rule.high is not None and value > rule.high):
                flags.append(RedFlag(rule.id, rule.level, rule.label,
                                     "Contact your doctor today about this result, or seek urgent care if you feel unwell.",
                                     f"{finding.test}: {finding.value} {finding.unit or ''}".strip()))

    for allergy in allergies or []:
        family = ALLERGY_FAMILIES.get(allergy.lower().strip(), (allergy.lower().strip(),))
        for med in extraction.medicines:
            names = f"{med.name.value or ''} {med.generic_name.value or ''}".lower()
            if any(f and f in names for f in family):
                flags.append(RedFlag("A01", "urgent", f"Possible allergy match: {allergy}",
                                     "Do not take this medicine until your doctor or pharmacist confirms it is suitable.",
                                     f"{med.name.value} vs recorded allergy '{allergy}'"))
    return flags


def highest_level(flags: list[RedFlag]) -> str | None:
    if not flags:
        return None
    return max((f.level for f in flags), key=URGENCY_ORDER.get)
