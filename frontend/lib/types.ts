export type Urgency = "emergency" | "urgent" | "routine" | "informational";

export interface FieldValue { value: string | null; confidence: number }

export interface ExtractedMedicine {
  name: FieldValue; strength: FieldValue; dosage_as_written: FieldValue; frequency_as_written: FieldValue;
  duration_as_written: FieldValue; route: FieldValue; instructions_as_written: FieldValue;
  generic_name: FieldValue; generic_name_inferred: boolean;
}

export interface LabFinding { test: string; value: string | null; unit: string | null; reference_range: string | null; flag_as_printed: string | null; confidence: number }

export interface Extraction {
  document_type: "prescription" | "lab_report" | "other_medical" | "not_medical" | "unreadable";
  handwritten: boolean; language: string | null; document_date: FieldValue;
  patient: { name: FieldValue; age: FieldValue; gender: FieldValue };
  doctor: { name: FieldValue; qualifications: FieldValue; registration_number: FieldValue; clinic: FieldValue; contact: FieldValue };
  medicines: ExtractedMedicine[]; diagnosis_as_written: FieldValue; clinical_notes_as_written: FieldValue;
  tests_recommended: string[]; follow_up_as_written: FieldValue; follow_up_date: string | null;
  lab_findings: LabFinding[]; unclear_items: { item: string; reason: string }[]; overall_confidence: number;
}

export interface Reference { id: string; title: string; url: string; publisher: string; note?: string; sections: Record<string, string>; for_medicine?: string }

export interface MedicineCard {
  extracted: ExtractedMedicine;
  ai: { name: string; purpose_general: string | null; precautions: string[]; common_side_effects: string[]; interaction_flags: string[]; source_ids: string[]; uncertainty: string | null } | null;
  references: Reference[];
}

export interface NextSteps {
  urgency: Urgency;
  urgency_reasons: { rule_id: string; label: string | null; level: string; action: string; evidence: string }[];
  actions: string[]; what_it_says: string | null; what_to_understand: string[];
  follow_up: { as_written: string | null; date: string | null; overdue: boolean };
  follow_up_consultation_suggested: boolean; tests_to_schedule: string[];
  contact_doctor_for_clarification: boolean; clarification_items: string[];
  suggested_specialty: string; rules_version: string; rules_status: string;
}

export interface Analysis {
  id: string; document_id: string;
  status: "pending" | "needs_ai_consent" | "extracting" | "awaiting_verification" | "analysing" | "complete" | "failed";
  error: string | null; provider: string | null; model: string | null; overall_confidence: number | null;
  extracted: Extraction | null; verified: Extraction | null;
  explanation: {
    summary: string | null; doctor_recommendations: string | null; report_findings: string | null;
    questions_to_ask_doctor: string[]; uncertainty_note: string | null; medicines: MedicineCard[];
    lab_findings: LabFinding[]; references: Reference[]; safety_warnings: string[]; disclaimer: string; provider: string | null;
  } | null;
  next_steps: NextSteps | null; urgency: Urgency | null; warnings: string[]; injection_suspected: boolean;
  document: DocumentMeta; proposed_reminders: { kind: string; title: string; due_at: string }[]; created_at: string;
}

export interface DocumentMeta { id: string; kind: "prescription" | "report"; filename: string; mime_type?: string; size_bytes?: number; status: string; uploaded_at: string; analysis_id?: string | null; urgency?: Urgency | null }

export interface Doctor {
  id: string; provider: string; provider_ref: string; name: string; kind: string; specialties: string[];
  lat: number; lon: number; address: string | null; facility: string | null; qualifications: string | null;
  phone: string | null; website: string | null; booking_url: string | null; map_url: string | null; opening_hours: string | null;
  fee: { amount: number; currency: string; source: string } | null;
  rating: { value: number; count: number; source: string; source_url: string | null } | null;
  registration: { number: string | null; council: string | null; verified: boolean; verified_by: string | null; verified_at: string | null } | null;
  availability: { live: boolean; slots: string[]; note: string };
  distance_km: number | null; data_source: string; data_source_url: string | null; attribution: string | null;
  saved_id?: string;
}

export interface Appointment {
  id: string; doctor: { id: string; name: string; address: string | null; phone: string | null; booking_url: string | null; kind: string };
  date: string; time: string; consult_type: "in_person" | "online"; booking_channel: string; verified_by_provider: boolean;
  status: "scheduled" | "cancelled" | "completed"; notes?: string | null; label?: string;
}

export interface User { id: string; email: string; full_name: string | null; role: string; birth_year: number | null; gender: string | null; city: string | null; preferred_language: string; created_at: string | null }

export interface PublicConfig {
  demo_mode: boolean; ai: { configured: boolean; provider: string; model: string | null };
  doctor_providers: string[]; google_places_enabled: boolean; google_sign_in: boolean; google_client_id: string | null;
  email_enabled: boolean; push_enabled: boolean; vapid_public_key: string | null; live_booking_integrations: string[];
  symptom_checklist: { id: string; label: string }[]; red_flag_rules: { version: string; status: string };
  max_upload_mb: number; emergency_number: string; demo_build?: boolean;
}

export interface Dashboard {
  documents: DocumentMeta[]; medicines: { name: string; analysis_id: string; frequency: string | null }[];
  upcoming_appointments: Appointment[]; past_appointments: Appointment[];
  reminders: { id: string; title: string; kind: string; due_at: string }[]; saved_doctors: Doctor[]; counts: { documents: number };
}

export interface SearchParams { lat: number; lon: number; radius_km?: number; specialty?: string; q?: string; min_rating?: number; max_fee?: number; available_only?: boolean; verified_only?: boolean }
export interface SearchResult { results: Doctor[]; total: number; providers: string[]; errors: string[]; notes: string[] }
