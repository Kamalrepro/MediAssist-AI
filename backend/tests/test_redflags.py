from app.ai import redflags
from app.ai.schemas import Extraction


def ex(**kw):
    return Extraction.model_validate({"document_type": "prescription", **kw})


def test_symptom_rules_fire_for_reported_symptoms():
    for sym, rule in [("chest_pain", "E01"), ("breathing", "E02"), ("stroke", "E03"), ("unconscious", "E04"),
                      ("allergy", "E05"), ("bleeding", "E06"), ("self_harm", "E07")]:
        flags = redflags.evaluate(ex(), [sym])
        assert flags and flags[0].rule_id == rule and flags[0].level == "emergency", sym


def test_free_text_symptoms():
    assert redflags.highest_level(redflags.evaluate(ex(), symptom_text="I suddenly can't breathe")) == "emergency"
    assert redflags.highest_level(redflags.evaluate(ex(), symptom_text="mild cough since 2 days")) is None


def test_self_harm_points_to_helpline():
    flag = redflags.evaluate(ex(), ["self_harm"])[0]
    assert "14416" in flag.action and "112" in flag.action


def test_condition_written_on_document_is_capped_at_urgent():
    flags = redflags.evaluate(ex(diagnosis_as_written={"value": "chest pain, ? angina", "confidence": 0.8}))
    assert flags and flags[0].level == "urgent"


def test_critical_lab_values():
    report = ex(document_type="lab_report", lab_findings=[
        {"test": "Fasting Blood Glucose", "value": "452", "unit": "mg/dL"},
        {"test": "Haemoglobin", "value": "6.1", "unit": "g/dL"},
        {"test": "Serum Sodium", "value": "138", "unit": "mmol/L"},
    ])
    ids = {f.rule_id for f in redflags.evaluate(report)}
    assert ids == {"L01", "L04"}


def test_lab_rule_needs_matching_unit():
    report = ex(document_type="lab_report", lab_findings=[{"test": "Glucose", "value": "25", "unit": "mmol/L"}])
    assert redflags.evaluate(report) == []


def test_allergy_family_match():
    rx = ex(medicines=[{"name": {"value": "Augmentin 625", "confidence": 0.9},
                        "generic_name": {"value": "amoxicillin + clavulanate", "confidence": 0.8}}])
    flags = redflags.evaluate(rx, allergies=["Penicillin"])
    assert flags and flags[0].rule_id == "A01" and flags[0].level == "urgent"


def test_no_flags_for_routine_prescription():
    rx = ex(medicines=[{"name": {"value": "Paracetamol 500", "confidence": 0.9}}])
    assert redflags.evaluate(rx, [], None, ["sulfa"]) == []
