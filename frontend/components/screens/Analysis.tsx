"use client";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "../AppShell";
import { Alert, Badge, Button, Card, Check, Confidence, Empty, H1, Input, Label, Loading, Textarea, URGENCY, UrgencyBadge, cx, fmtDate } from "../ui";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/client";
import { Link, useNav } from "@/lib/nav";
import type { Analysis as A, ExtractedMedicine, Extraction, FieldValue, MedicineCard } from "@/lib/types";
import { medicineSchedule } from "@/lib/insights";

const blank = (): FieldValue => ({ value: null, confidence: 1 });
const MED_FIELDS: [keyof ExtractedMedicine, string][] = [
  ["name", "Medicine"], ["dosage_as_written", "Dose"], ["frequency_as_written", "How often"], ["duration_as_written", "For how long"], ["instructions_as_written", "Instructions"],
];

function FieldEdit({ id, label, field, onChange, placeholder }: { id: string; label: string; field: FieldValue; onChange: (v: string) => void; placeholder?: string }) {
  const low = field.value !== null && field.confidence < 0.6;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2"><Label htmlFor={id}>{label}</Label>{field.value !== null && <Confidence value={field.confidence} />}</div>
      <Input id={id} value={field.value ?? ""} placeholder={placeholder ?? "Not written"} onChange={(e) => onChange(e.target.value)}
        className={cx(low && "border-urgent bg-urgent-bg/40")} aria-invalid={low} />
    </div>
  );
}

function Verify({ a, onDone }: { a: A; onDone: (x: A) => void }) {
  const { config } = useAuth();
  const [ex, setEx] = useState<Extraction>(() => structuredClone((a.verified ?? a.extracted)!));
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [symptomText, setSymptomText] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isReport = ex.document_type === "lab_report";

  const setMed = (i: number, k: keyof ExtractedMedicine, v: string) =>
    setEx((e) => { const m = [...e.medicines]; m[i] = { ...m[i], [k]: { value: v || null, confidence: 1 } }; return { ...e, medicines: m }; });
  const setTop = (k: "follow_up_as_written" | "diagnosis_as_written", v: string) => setEx((e) => ({ ...e, [k]: { value: v || null, confidence: 1 } }));

  async function submit() {
    setBusy(true); setError("");
    try {
      await api.verify(a.id, ex);
      onDone(await api.explain(a.id, symptoms, symptomText || undefined));
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <Alert tone="info" title="Step 1 of 2: check what was read">
        Compare each value with your {isReport ? "report" : "prescription"} and correct anything that is wrong. Leave a box empty if it is not written. Nothing will be guessed.
      </Alert>
      {a.warnings.map((w, i) => <Alert key={i} tone="warn">{w}</Alert>)}
      {ex.unclear_items.length > 0 && (
        <Card className="border-urgent/30 bg-urgent-bg/40">
          <h2 className="font-semibold text-urgent">Unclear or missing — ask your doctor or pharmacist</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] text-ink">{ex.unclear_items.map((u, i) => <li key={i}><strong>{u.item}:</strong> {u.reason}</li>)}</ul>
        </Card>
      )}

      {!isReport && (
        <Card>
          <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Medicines ({ex.medicines.length})</h2>
            <Button variant="ghost" onClick={() => setEx((e) => ({ ...e, medicines: [...e.medicines, { name: blank(), strength: blank(), dosage_as_written: blank(), frequency_as_written: blank(), duration_as_written: blank(), route: blank(), instructions_as_written: blank(), generic_name: blank(), generic_name_inferred: false }] }))}>+ Add a medicine</Button>
          </div>
          {ex.medicines.length === 0 && <Empty title="No medicines were read">Add them as written on the prescription, or re-upload a clearer photo.</Empty>}
          <div className="space-y-4">
            {ex.medicines.map((m, i) => (
              <fieldset key={i} className="rounded-xl border border-line p-4">
                <legend className="px-1 text-sm font-semibold text-ink-soft">Medicine {i + 1}</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {MED_FIELDS.map(([k, label]) => <FieldEdit key={k} id={`m${i}-${k}`} label={label} field={m[k] as FieldValue} onChange={(v) => setMed(i, k, v)} />)}
                </div>
                <button className="mt-2 min-h-11 text-sm font-semibold text-emergency" onClick={() => setEx((e) => ({ ...e, medicines: e.medicines.filter((_, j) => j !== i) }))}>Remove this medicine</button>
              </fieldset>
            ))}
          </div>
        </Card>
      )}

      {isReport && (
        <Card>
          <h2 className="mb-3 text-lg font-semibold">Results ({ex.lab_findings.length})</h2>
          <div className="scroll"><table className="w-full text-left text-[15px]">
            <thead><tr className="text-ink-soft"><th className="py-2">Test</th><th>Value</th><th>Unit</th><th>Range</th><th>Flag</th></tr></thead>
            <tbody>{ex.lab_findings.map((f, i) => (
              <tr key={i} className="border-t border-line">
                {(["test", "value", "unit", "reference_range", "flag_as_printed"] as const).map((k) => (
                  <td key={k} className="py-1 pr-2"><Input aria-label={`${k} ${i + 1}`} value={f[k] ?? ""} onChange={(e) => setEx((x) => { const l = [...x.lab_findings]; l[i] = { ...l[i], [k]: e.target.value || null }; return { ...x, lab_findings: l }; })} /></td>
                ))}
              </tr>))}</tbody>
          </table></div>
        </Card>
      )}

      <Card>
        <h2 className="mb-3 text-lg font-semibold">Other details</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldEdit id="dx" label="Diagnosis or notes, as written" field={ex.diagnosis_as_written} onChange={(v) => setTop("diagnosis_as_written", v)} />
          <FieldEdit id="fu" label="Follow-up, as written" field={ex.follow_up_as_written} onChange={(v) => setTop("follow_up_as_written", v)} />
          <div><Label htmlFor="fud" hint="(only if a date is written)">Follow-up date</Label><Input id="fud" type="date" value={ex.follow_up_date ?? ""} onChange={(e) => setEx({ ...ex, follow_up_date: e.target.value || null })} /></div>
          <div><Label htmlFor="tests" hint="(comma-separated)">Tests recommended</Label><Input id="tests" value={ex.tests_recommended.join(", ")} onChange={(e) => setEx({ ...ex, tests_recommended: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} /></div>
        </div>
        {ex.doctor.name.value && <p className="mt-3 text-sm text-ink-soft">Prescribed by: {ex.doctor.name.value}{ex.doctor.registration_number.value ? ` · Reg. ${ex.doctor.registration_number.value}` : ""}</p>}
      </Card>

      <Card>
        <h2 className="text-lg font-semibold">Step 2: how are you feeling right now?</h2>
        <p className="mb-3 text-[15px] text-ink-soft">Tick anything you have now. This is checked by fixed safety rules, not by AI.</p>
        <div className="grid gap-x-6 sm:grid-cols-2">
          {(config?.symptom_checklist ?? []).map((s) => (
            <Check key={s.id} id={`s-${s.id}`} checked={symptoms.includes(s.id)} onChange={(v) => setSymptoms((l) => v ? [...l, s.id] : l.filter((x) => x !== s.id))}>{s.label}</Check>
          ))}
        </div>
        {symptoms.length > 0 && <div className="mt-3"><Alert tone="emergency" title="If this is happening now, call 112 or go to the nearest emergency department.">Do not wait for this app.</Alert></div>}
        <div className="mt-3"><Label htmlFor="stext" hint="(optional)">Anything else you are feeling</Label><Textarea id="stext" rows={2} maxLength={1000} value={symptomText} onChange={(e) => setSymptomText(e.target.value)} /></div>
      </Card>

      {error && <Alert tone="error">{error}</Alert>}
      <Card className="bg-brand-50">
        <Check id="confirm" checked={confirmed} onChange={setConfirmed}>I have checked these details against my document.</Check>
        <Button className="mt-3 w-full sm:w-auto" disabled={!confirmed} loading={busy} onClick={submit}>Explain my {isReport ? "report" : "prescription"}</Button>
      </Card>
    </div>
  );
}

function MedCard({ m, refs }: { m: MedicineCard; refs: Record<string, string> }) {
  const e = m.extracted;
  return (
    <Card as="article">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-lg font-semibold text-ink">{e.name.value ?? "Unreadable medicine name"}</h3>
        {e.generic_name.value && <Badge tone="info">{e.generic_name.value}{e.generic_name_inferred ? " (likely)" : ""}</Badge>}
      </div>
      <div className="mt-3 rounded-xl bg-sky-50 p-3">
        <p className="text-xs font-semibold uppercase text-ink-faint">From your prescription</p>
        <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-[15px] sm:grid-cols-4">
          <div><dt className="text-ink-faint">Dose</dt><dd className="font-medium">{e.dosage_as_written.value ?? <span className="text-urgent">Not written</span>}</dd></div>
          <div><dt className="text-ink-faint">How often</dt><dd className="font-medium">{e.frequency_as_written.value ?? <span className="text-urgent">Not written</span>}</dd></div>
          <div><dt className="text-ink-faint">For how long</dt><dd className="font-medium">{e.duration_as_written.value ?? <span className="text-urgent">Not written</span>}</dd></div>
          <div><dt className="text-ink-faint">Instructions</dt><dd className="font-medium">{e.instructions_as_written.value ?? "—"}</dd></div>
        </dl>
      </div>
      {m.ai ? (
        <div className="mt-3 space-y-2 text-[15px]">
          <p className="text-xs font-semibold uppercase text-ink-faint">AI explanation</p>
          {m.ai.purpose_general && <p><strong>Commonly used for:</strong> {m.ai.purpose_general}</p>}
          {m.ai.precautions.length > 0 && <div><strong>Precautions</strong><ul className="list-disc pl-5">{m.ai.precautions.map((p, i) => <li key={i}>{p}</li>)}</ul></div>}
          {m.ai.common_side_effects.length > 0 && <p><strong>Common side effects:</strong> {m.ai.common_side_effects.join(", ")}</p>}
          {m.ai.interaction_flags.length > 0 && <Alert tone="warn" title="For your pharmacist or doctor to review">{m.ai.interaction_flags.join(" ")}</Alert>}
          {m.ai.uncertainty && <p className="text-ink-soft"><em>{m.ai.uncertainty}</em></p>}
          {m.ai.source_ids.length > 0 && <p className="text-sm text-ink-faint">Sources: {m.ai.source_ids.map((s) => refs[s] ?? s).join(", ")}</p>}
        </div>
      ) : <p className="mt-3 text-[15px] text-ink-soft">No AI explanation for this medicine. Ask your pharmacist about its use and side effects.</p>}
    </Card>
  );
}

function ScheduleCard({ meds }: { meds: ExtractedMedicine[] }) {
  const rows = meds.map((m) => ({ name: m.name.value ?? "Unreadable name", s: medicineSchedule(m), duration: m.duration_as_written.value }));
  return (
    <Card className="lg:col-span-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Your daily schedule</h2>
        <span className="text-xs text-ink-faint">Expanded from the shorthand your doctor wrote</span>
      </div>
      <div className="scroll mt-3"><table className="w-full min-w-[480px] text-left text-[15px]">
        <thead><tr className="text-sm text-ink-soft"><th className="py-2 pr-2 font-semibold">Medicine</th><th className="px-2 text-center font-semibold">Morning</th><th className="px-2 text-center font-semibold">Afternoon</th><th className="px-2 text-center font-semibold">Night</th><th className="pl-2 font-semibold">For</th></tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={i} className="border-t border-line">
            <td className="py-2.5 pr-2 font-medium text-ink">{r.name}</td>
            {r.s?.slots ? r.s.slots.map((v, j) => (
              <td key={j} className="px-2 text-center">{v ? <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-lg bg-brand-50 px-2 font-semibold text-brand-800">{v}</span> : <span className="text-ink-faint">—</span>}</td>
            )) : <td colSpan={3} className="px-2 text-center text-ink-soft">{r.s?.when ?? <span className="text-urgent">Timing not in standard form — check your prescription</span>}</td>}
            <td className="pl-2 text-ink-soft">{r.duration ?? <span className="text-urgent">not written</span>}{r.s?.slots && r.s.when ? <span className="block text-xs">{r.s.when}</span> : null}</td>
          </tr>))}</tbody>
      </table></div>
      <p className="mt-2 text-xs text-ink-faint">Numbers are tablets or doses per time as written (e.g. 1-0-1 = morning and night). If this differs from what your doctor told you, follow your doctor.</p>
    </Card>
  );
}

function Results({ a, onChange }: { a: A; onChange: (x: A) => void }) {
  const ns = a.next_steps!;
  const ex = a.explanation!;
  const nav = useNav();
  const [tab, setTab] = useState<"steps" | "meds" | "report" | "read">("steps");
  const [added, setAdded] = useState<Record<number, string>>({});
  const u = URGENCY[ns.urgency];
  const refs = Object.fromEntries(ex.references.map((r) => [r.id, r.title]));
  const isReport = (a.verified ?? a.extracted)?.document_type === "lab_report";
  const tabs = [["steps", "Next steps"], ...(isReport ? [["report", "Report results"]] : [["meds", `Medicines (${ex.medicines.length})`]]), ["read", "What was read"]] as [typeof tab, string][];

  async function addReminder(i: number) {
    const r = a.proposed_reminders[i];
    try { await api.createReminder({ ...r, analysis_id: a.id }); setAdded((s) => ({ ...s, [i]: "Added" })); }
    catch (e) { setAdded((s) => ({ ...s, [i]: (e as Error).message })); }
  }

  return (
    <div className="space-y-4">
      {ns.urgency === "emergency" ? (
        <div role="alert" className="rounded-2xl bg-emergency p-6 text-white">
          <p className="text-2xl font-semibold">Get emergency help now</p>
          <p className="mt-2 text-lg">{ns.actions[0]}</p>
          <a href="tel:112" className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-white px-6 text-lg font-bold text-emergency">Call 112</a>
          <ul className="mt-4 list-disc pl-5">{ns.urgency_reasons.filter((r) => r.level === "emergency").map((r, i) => <li key={i}>{r.label}{r.action && r.action !== ns.actions[0] ? ` — ${r.action}` : ""}</li>)}</ul>
        </div>
      ) : (
        <div className={cx("rounded-2xl p-5", u.cls.replace("text-white", ""))}>
          <div className="flex items-center gap-3"><UrgencyBadge level={ns.urgency} /><p className="font-semibold">{u.desc}</p></div>
          <ul className="mt-2 list-disc pl-5 text-[15px]">{ns.actions.map((x, i) => <li key={i}>{x}</li>)}</ul>
          {ns.urgency_reasons.length > 0 && <ul className="mt-2 text-sm">{ns.urgency_reasons.map((r, i) => <li key={i}><strong>{r.label}</strong>{r.evidence ? ` (${r.evidence})` : ""}</li>)}</ul>}
        </div>
      )}

      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cx("min-h-11 shrink-0 border-b-2 px-4 text-[15px] font-semibold", tab === k ? "border-brand-600 text-brand-800" : "border-transparent text-ink-soft")}>{label}</button>
        ))}
      </div>

      {tab === "steps" && (
        <div className="grid gap-4 lg:grid-cols-2">
          {!isReport && ex.medicines.length > 0 && <ScheduleCard meds={ex.medicines.map((m) => m.extracted)} />}
          <Card>
            <h2 className="text-lg font-semibold">What your {isReport ? "report" : "prescription"} says</h2>
            <p className="mt-2 text-[15px] leading-relaxed">{ex.summary ?? "An AI summary is not available. Your verified details are shown under the other tabs."}</p>
            {ex.doctor_recommendations && <><h3 className="mt-4 font-semibold">Your doctor&apos;s instructions, explained</h3><p className="mt-1 text-[15px]">{ex.doctor_recommendations}</p></>}
            <p className="mt-3 text-xs text-ink-faint">AI-generated explanation{ex.provider ? ` (${ex.provider})` : ""}. May contain mistakes.</p>
          </Card>
          <Card>
            <h2 className="text-lg font-semibold">Follow-up and tests</h2>
            <ul className="mt-2 space-y-2 text-[15px]">
              <li><strong>Follow-up requested:</strong> {ns.follow_up.as_written ?? (ns.follow_up.date ? fmtDate(ns.follow_up.date) : "None written")}{ns.follow_up.overdue && <span className="ml-2 text-urgent">(date has passed — contact your doctor)</span>}</li>
              <li><strong>Follow-up visit suggested:</strong> {ns.follow_up_consultation_suggested ? "Yes" : "Not specifically"}</li>
              <li><strong>Tests to schedule:</strong> {ns.tests_to_schedule.length ? ns.tests_to_schedule.join(", ") : "None written"}</li>
            </ul>
            {a.proposed_reminders.length > 0 && (
              <div className="mt-4 space-y-2">{a.proposed_reminders.map((r, i) => (
                <div key={i} className="flex items-center justify-between gap-2 rounded-xl border border-line p-3 text-[15px]">
                  <span>{r.title} · {fmtDate(r.due_at)}</span>
                  {added[i] ? <span className="text-sm text-ink-soft">{added[i]}</span> : <Button variant="secondary" onClick={() => addReminder(i)}>Remind me</Button>}
                </div>))}</div>
            )}
            <Button className="mt-4" variant="secondary" onClick={() => nav.go("doctors", { specialty: ns.suggested_specialty })}>Find a {ns.suggested_specialty.toLowerCase()} nearby</Button>
          </Card>
          {ns.contact_doctor_for_clarification && (
            <Card className="border-urgent/30">
              <h2 className="text-lg font-semibold text-urgent">Ask your doctor or pharmacist to clarify</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px]">{ns.clarification_items.map((c, i) => <li key={i}>{c}</li>)}</ul>
            </Card>
          )}
          {ex.questions_to_ask_doctor.length > 0 && (
            <Card>
              <h2 className="text-lg font-semibold">Questions you could ask</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px]">{ex.questions_to_ask_doctor.map((q, i) => <li key={i}>{q}</li>)}</ul>
            </Card>
          )}
        </div>
      )}

      {tab === "meds" && <div className="grid gap-4 lg:grid-cols-2">{ex.medicines.map((m, i) => <MedCard key={i} m={m} refs={refs} />)}</div>}

      {tab === "report" && (
        <Card>
          {ex.report_findings && <p className="mb-4 text-[15px] leading-relaxed">{ex.report_findings}</p>}
          <div className="scroll"><table className="w-full text-left text-[15px]">
            <thead><tr className="text-ink-soft"><th className="py-2">Test</th><th>Result</th><th>Reference range</th><th>Flag on report</th></tr></thead>
            <tbody>{ex.lab_findings.map((f, i) => (
              <tr key={i} className="border-t border-line"><td className="py-2 font-medium">{f.test}</td><td>{f.value} {f.unit}</td><td>{f.reference_range ?? "—"}</td><td>{f.flag_as_printed ? <Badge tone="warn">{f.flag_as_printed}</Badge> : "—"}</td></tr>))}</tbody>
          </table></div>
          <p className="mt-3 text-sm text-ink-faint">Only your doctor can interpret results in the context of your health.</p>
        </Card>
      )}

      {tab === "read" && (
        <Card>
          <p className="text-[15px] text-ink-soft">These are the details you confirmed. They are used exactly as written; the AI never changes doses.</p>
          <Button variant="secondary" className="mt-3" onClick={() => onChange({ ...a, status: "awaiting_verification" })}>Correct details and explain again</Button>
        </Card>
      )}

      {ex.references.length > 0 && (
        <Card>
          <h2 className="font-semibold">Sources</h2>
          <ul className="mt-2 space-y-1 text-[15px]">{ex.references.map((r) => (
            <li key={r.id}><a href={r.url} target="_blank" rel="noreferrer" className="text-brand-700 underline">{r.title}</a> — {r.publisher}{r.note ? `. ${r.note}` : ""}</li>))}</ul>
        </Card>
      )}
      {ex.safety_warnings.length > 0 && <details className="rounded-xl border border-line bg-white p-4 text-sm text-ink-soft"><summary className="cursor-pointer font-semibold">Safety checks applied ({ex.safety_warnings.length})</summary><ul className="mt-2 list-disc pl-5">{ex.safety_warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></details>}
      <p className="text-sm text-ink-faint">{ex.disclaimer} Safety rules version {ns.rules_version}: {ns.rules_status}.</p>
    </div>
  );
}

export default function Analysis() {
  const nav = useNav();
  const id = nav.params.id;
  const [a, setA] = useState<A | null>(null);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!id) { setError("No analysis selected."); return; }
    let stop = false;
    const tick = async () => {
      try {
        const x = await api.analysis(id);
        if (stop) return;
        setA(x);
        if (["pending", "extracting", "analysing"].includes(x.status)) timer.current = setTimeout(tick, 2000);
      } catch (e) { setError((e as Error).message); }
    };
    tick();
    return () => { stop = true; clearTimeout(timer.current); };
  }, [id]);

  async function enableAi() {
    try {
      await api.setConsent("ai_processing", true);
      const r = await api.reanalyse(a!.document_id);
      nav.replace("analysis", { id: r.analysis_id });
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <AppShell>
      <H1 sub={a ? `${a.document.filename} · uploaded ${fmtDate(a.document.uploaded_at)}` : undefined}>
        {a?.document.kind === "report" ? "Report analysis" : "Prescription analysis"}
      </H1>
      {error && <Alert tone="error">{error}</Alert>}
      {!a && !error && <Loading />}
      {a && ["pending", "extracting"].includes(a.status) && <Card><Loading label="Reading your document (this can take up to a minute)" /></Card>}
      {a?.status === "analysing" && <Card><Loading label="Preparing your explanation" /></Card>}
      {a?.status === "needs_ai_consent" && (
        <Alert tone="info" title="Your document is stored, but not analysed">
          You chose not to send documents to the AI provider. <button className="font-semibold underline" onClick={enableAi}>Allow AI processing and analyse this document</button>
        </Alert>
      )}
      {a?.status === "failed" && (
        <Alert tone="error" title="We couldn't read this document">
          {a.error} <Link to="upload" className="font-semibold underline">Upload another photo</Link>
        </Alert>
      )}
      {a?.status === "awaiting_verification" && <Verify a={a} onDone={setA} />}
      {a?.status === "complete" && a.next_steps && a.explanation && <Results a={a} onChange={setA} />}
    </AppShell>
  );
}
