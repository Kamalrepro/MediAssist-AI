# Medical safety design

MediAssist AI explains documents a doctor already wrote. It must never act as the doctor.

## Hard guarantees (enforced in code, not only in prompts)

| Guarantee | How | Test |
| --- | --- | --- |
| Never prescribes or changes treatment | Output guard removes sentences advising to stop, skip, start, switch, increase or decrease medicines | `test_unsafe_advice_is_removed` |
| Never invents a dose | Dose, frequency and duration shown to the user come only from the user-verified document; LLM text is never used for them | `test_safe_explanation_with_attributed_references`, `test_user_edits_win_over_ai_reading` |
| Never fabricates medicines | Explanations for medicines not on the verified document are dropped | `test_fabricated_medicine_is_dropped` |
| Never diagnoses | "You have / you are suffering from" sentences removed; diagnoses only restated if written on the document | `test_unsafe_advice_is_removed` |
| Side effects only from verified sources | Any side effect or precaution without a valid retrieved source id is removed and the user is told to ask a pharmacist | `test_side_effects_without_verified_source_are_removed` |
| Interactions flagged, never judged | Interaction notes always end "for your pharmacist or doctor to review"; "safe to combine" claims removed | `enforce_explanation_safety` |
| Emergencies never depend on the LLM | Only deterministic rules can set "emergency"; the LLM schema cannot express it | `test_llm_cannot_declare_emergency`, `test_redflags.py` |
| Missing information flagged | Missing dose/duration and low-confidence readings listed as "ask your doctor" | `test_missing_dosage_and_duration_are_flagged_not_invented` |
| Human verification before explanation | Nothing is explained until the user confirms the reading | UI + `verify` endpoint |
| Uncertainty stated | Confidence per value; uncertainty note; disclaimer on every result | UI |

## Red-flag rules (backend/app/ai/redflags.py, version 0.1.0)

- **Emergency** (reported symptoms): chest pain, severe breathing difficulty, stroke signs, unconsciousness or seizure,
  severe allergic reaction, heavy bleeding, self-harm thoughts (adds Tele-MANAS 14416), poisoning or overdose → call 112.
- **Urgent**: fever with stiff neck or confusion, black or bloody stools, severe abdominal pain, new rash after a
  medicine; critical lab values (glucose <54 or >400 mg/dL, potassium <2.8 or >6.2 mmol/L, sodium <120 or >160 mmol/L,
  haemoglobin <7 g/dL, platelets <20,000); allergy-family matches (penicillin, sulfa, NSAID, aspirin).
- Conditions written on an old prescription are capped at "urgent" (history, not a current emergency).

**Status: draft.** Thresholds and wording must be reviewed and signed off by a registered medical practitioner
(medical director) before real-patient use. Record the reviewer, date and version here, and bump `RULES_VERSION` on
every change. The UI shows the rules' status on every result.

## Clinical governance before launch

1. Medical director signs off the rules, prompts and all patient-facing wording.
2. A test set of at least 300 real-world-like, de-identified prescriptions (printed and handwritten, Indian brands)
   with expected readings; measure reading accuracy per field and red-flag recall (target 100% on emergencies).
3. Weekly review of a sample of analyses and every user-reported problem; incident log.
4. Re-run the test set after any model, prompt or rule change.
