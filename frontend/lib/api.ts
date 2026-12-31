// HTTP client for the MediAssist API. The access token lives only in memory; the refresh token is an
// httpOnly cookie on /api/auth, so page scripts can never read it.
import type {
  Analysis, Appointment, Dashboard, Doctor, DocumentMeta, Extraction, PublicConfig, SearchParams, SearchResult, User,
} from "./types";

export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: unknown) { super(message); }
}

export interface AuthResult { access_token: string; user: User; expires_in: number }

export interface Api {
  config(): Promise<PublicConfig>;
  register(body: { email: string; password: string; full_name?: string; consents: Record<string, boolean> }): Promise<AuthResult>;
  login(email: string, password: string): Promise<AuthResult>;
  google(idToken: string, consents?: Record<string, boolean>): Promise<AuthResult>;
  restore(): Promise<AuthResult | null>;
  logout(): Promise<void>;
  me(): Promise<User & { health_profile: { allergies?: string[]; conditions?: string[]; notes?: string | null }; consents: Record<string, boolean> }>;
  updateMe(body: Partial<User>): Promise<User>;
  updateHealth(body: { allergies: string[]; conditions: string[]; notes?: string | null }): Promise<unknown>;
  consents(): Promise<{ notice_version: string; purposes: { purpose: string; label: string; granted: boolean }[]; history: { purpose: string; granted: boolean; at: string }[] }>;
  setConsent(purpose: string, granted: boolean): Promise<Record<string, boolean>>;
  exportData(): Promise<unknown>;
  deleteAccount(): Promise<void>;
  myAudit(): Promise<{ action: string; resource_type: string | null; at: string }[]>;
  dashboard(): Promise<Dashboard>;
  upload(file: File, kind: "prescription" | "report", syntheticAck: boolean): Promise<{ document: DocumentMeta; analysis_id: string; analysis_status: string }>;
  documents(): Promise<DocumentMeta[]>;
  documentBlob(id: string): Promise<Blob>;
  deleteDocument(id: string): Promise<void>;
  reanalyse(docId: string): Promise<{ analysis_id: string }>;
  analysis(id: string): Promise<Analysis>;
  verify(id: string, extraction: Extraction): Promise<Analysis>;
  explain(id: string, symptoms: string[], symptomText?: string): Promise<Analysis>;
  specialties(): Promise<string[]>;
  searchDoctors(p: SearchParams): Promise<SearchResult>;
  doctor(id: string): Promise<Doctor>;
  slots(id: string): Promise<{ live: boolean; slots: string[]; note: string; booking_url: string | null; phone: string | null }>;
  saved(): Promise<Doctor[]>;
  saveDoctor(id: string): Promise<Doctor>;
  unsaveDoctor(savedId: string): Promise<void>;
  createAppointment(body: { doctor_id: string; appointment_date: string; appointment_time: string; consult_type: string; booking_channel: string; user_confirms_booked_with_clinic: boolean; notes?: string; reminders?: boolean }): Promise<Appointment>;
  appointments(): Promise<Appointment[]>;
  reschedule(id: string, date: string, time: string): Promise<Appointment>;
  cancelAppointment(id: string): Promise<Appointment & { reminder: string }>;
  reminders(): Promise<{ id: string; title: string; kind: string; due_at: string; sent_at: string | null }[]>;
  createReminder(body: { title: string; kind: string; due_at: string; analysis_id?: string }): Promise<unknown>;
  deleteReminder(id: string): Promise<void>;
  subscribePush(sub: { endpoint: string; p256dh: string; auth: string }): Promise<unknown>;
  adminStats(): Promise<Record<string, unknown>>;
  adminAudit(): Promise<{ at: string; user_id: string | null; action: string; resource_type: string | null; ip: string | null }[]>;
  adminVerify(body: Record<string, unknown>): Promise<unknown>;
  adminRules(): Promise<{ version: string; status: string; symptom_rules: { id: string; level: string; label: string }[]; lab_rules: { id: string; label: string }[] }>;
}

const BASE = (process.env.NEXT_PUBLIC_API_BASE || "").replace(/\/$/, "");
let accessToken: string | null = null;
let refreshing: Promise<AuthResult | null> | null = null;
export const authEvents = new EventTarget();

function messageFrom(data: unknown, status: number): string {
  const d = data as { detail?: unknown; errors?: { field: string; message: string }[] } | undefined;
  if (d?.errors?.length) return d.errors.map((e) => `${e.field ? e.field + ": " : ""}${e.message}`).join("; ");
  if (typeof d?.detail === "string") return d.detail;
  if (d?.detail && typeof d.detail === "object" && "message" in (d.detail as object)) return String((d.detail as { message: string }).message);
  if (status === 429) return "Too many requests. Please wait a minute and try again.";
  if (status >= 500) return "The server had a problem. Please try again shortly.";
  return "Request failed";
}

async function raw(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const headers = new Headers(init.headers);
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  headers.set("X-Requested-With", "mediassist");
  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}`, { ...init, headers, credentials: "include" });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection; the free server may take up to a minute to wake up.");
  }
  if (res.status === 401 && retry && !path.startsWith("/auth/")) {
    const restored = await refreshSession();
    if (restored) return raw(path, init, false);
    authEvents.dispatchEvent(new Event("expired"));
  }
  return res;
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await raw(path, init);
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => undefined);
  if (!res.ok) throw new ApiError(res.status, messageFrom(data, res.status), data);
  return data as T;
}

const json = (method: string, body?: unknown): RequestInit => ({
  method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
});

async function refreshSession(): Promise<AuthResult | null> {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const r = await fetch(`${BASE}/api/auth/refresh`, { method: "POST", credentials: "include", headers: { "X-Requested-With": "mediassist" } });
        if (!r.ok) { accessToken = null; return null; }
        const data = (await r.json()) as AuthResult;
        accessToken = data.access_token;
        return data;
      } catch { return null; } finally { setTimeout(() => (refreshing = null), 0); }
    })();
  }
  return refreshing;
}

function setSession<T extends AuthResult>(r: T): T { accessToken = r.access_token; return r; }
const qs = (p: Record<string, unknown>) =>
  new URLSearchParams(Object.entries(p).filter(([, v]) => v !== undefined && v !== "" && v !== null).map(([k, v]) => [k, String(v)])).toString();
const enc = encodeURIComponent;

export const httpApi: Api = {
  config: () => req("/config"),
  register: async (b) => setSession(await req<AuthResult>("/auth/register", json("POST", b))),
  login: async (email, password) => setSession(await req<AuthResult>("/auth/login", json("POST", { email, password }))),
  google: async (id_token, consents) => setSession(await req<AuthResult>("/auth/google", json("POST", { id_token, consents }))),
  restore: () => refreshSession(),
  logout: async () => { await req("/auth/logout", { method: "POST" }).catch(() => undefined); accessToken = null; },
  me: () => req("/me"),
  updateMe: (b) => req("/me", json("PATCH", b)),
  updateHealth: (b) => req("/me/health-profile", json("PUT", b)),
  consents: () => req("/me/consents"),
  setConsent: (purpose, granted) => req("/me/consents", json("POST", { purpose, granted })),
  exportData: () => req("/me/export"),
  deleteAccount: async () => { await req("/me", { method: "DELETE" }); accessToken = null; },
  myAudit: () => req("/me/audit-log"),
  dashboard: () => req("/me/dashboard"),
  upload: (file, kind, ack) => {
    const fd = new FormData();
    fd.append("file", file); fd.append("kind", kind); fd.append("synthetic_ack", String(ack));
    return req("/documents", { method: "POST", body: fd });
  },
  documents: () => req("/documents"),
  documentBlob: async (id) => {
    const res = await raw(`/documents/${id}/file`);
    if (!res.ok) throw new ApiError(res.status, "Could not open the document");
    return res.blob();
  },
  deleteDocument: (id) => req(`/documents/${id}`, { method: "DELETE" }),
  reanalyse: (docId) => req(`/documents/${docId}/analyses`, { method: "POST" }),
  analysis: (id) => req(`/analyses/${id}`),
  verify: (id, extraction) => req(`/analyses/${id}/verify`, json("PUT", { extraction, confirmed: true })),
  explain: (id, symptoms, symptom_text) => req(`/analyses/${id}/explain`, json("POST", { symptoms, symptom_text })),
  specialties: () => req("/doctors/specialties"),
  searchDoctors: (p) => req(`/doctors/search?${qs(p as unknown as Record<string, unknown>)}`),
  doctor: (id) => req(`/doctors/listing/${id.split("/").map(enc).join("/")}`),
  slots: (id) => req(`/doctors/slots/${id.split("/").map(enc).join("/")}`),
  saved: () => req("/doctors/saved"),
  saveDoctor: (id) => req(`/doctors/saved/${id.split("/").map(enc).join("/")}`, { method: "POST" }),
  unsaveDoctor: (savedId) => req(`/doctors/saved/${savedId}`, { method: "DELETE" }),
  createAppointment: (b) => req("/appointments", json("POST", b)),
  appointments: () => req("/appointments"),
  reschedule: (id, appointment_date, appointment_time) =>
    req(`/appointments/${id}`, json("PATCH", { appointment_date, appointment_time, user_confirms_changed_with_clinic: true })),
  cancelAppointment: (id) => req(`/appointments/${id}/cancel`, { method: "POST" }),
  reminders: () => req("/reminders"),
  createReminder: (b) => req("/reminders", json("POST", b)),
  deleteReminder: (id) => req(`/reminders/${id}`, { method: "DELETE" }),
  subscribePush: (sub) => req("/me/push-subscriptions", json("POST", sub)),
  adminStats: () => req("/admin/stats"),
  adminAudit: () => req("/admin/audit-logs"),
  adminVerify: (b) => req("/admin/doctor-verifications", json("POST", b)),
  adminRules: () => req("/admin/red-flag-rules"),
};
