"use client";
import { useEffect, useState } from "react";
import { AppShell } from "../AppShell";
import DoctorMap from "../DoctorMap";
import { Alert, Badge, Button, Card, Check, Empty, H1, Input, Label, Loading, Select, Textarea, cx, fmtDate, todayLocal } from "../ui";
import { api, IS_DEMO_BUILD } from "@/lib/client";
import { Link, useNav } from "@/lib/nav";
import type { Appointment, Doctor } from "@/lib/types";

function useDoctor(id?: string) {
  const [d, setD] = useState<Doctor | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { if (id) api.doctor(id).then(setD).catch((e) => setError(e.message)); else setError("No doctor selected."); }, [id]);
  return { d, error };
}

function Row({ label, children, source }: { label: string; children: React.ReactNode; source?: string }) {
  return (
    <div className="grid gap-1 border-t border-line py-3 sm:grid-cols-[180px_1fr]">
      <dt className="text-sm font-semibold text-ink-soft">{label}</dt>
      <dd className="text-[15px] text-ink">{children}{source && <span className="block text-xs text-ink-faint">{source}</span>}</dd>
    </div>
  );
}

export function DoctorProfile() {
  const nav = useNav();
  const { d, error } = useDoctor(nav.params.id);
  const [saved, setSaved] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => { if (d) api.saved().then((l) => setSaved(l.find((s) => s.id === d.id)?.saved_id ?? null)).catch(() => undefined); }, [d]);

  async function toggleSave() {
    try {
      if (saved) { await api.unsaveDoctor(saved); setSaved(null); setMsg("Removed from saved doctors"); }
      else { const s = await api.saveDoctor(d!.id); setSaved(s.saved_id ?? null); setMsg("Saved"); }
    } catch (e) { setMsg((e as Error).message); }
  }

  return (
    <AppShell>
      {error && <Alert tone="error">{error}</Alert>}
      {!d && !error && <Loading />}
      {d && (
        <>
          <H1 sub={[d.specialties.join(", ") || "Speciality not listed", d.facility].filter(Boolean).join(" · ")}>{d.name}</H1>
          <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
            <Card>
              <div className="mb-3 flex flex-wrap gap-2">
                {d.registration?.verified ? <Badge tone="good">Verified registration</Badge> : <Badge>Registration not verified</Badge>}
                <Badge tone={d.availability.live ? "good" : "warn"}>{d.availability.live ? "Live availability" : "Availability unverified"}</Badge>
              </div>
              <dl>
                <Row label="Verified credentials" source={d.registration?.verified_by ?? undefined}>
                  {d.registration?.verified ? `${d.registration.number} · ${d.registration.council} (checked ${fmtDate(d.registration.verified_at)})` : "Not yet verified by MediAssist. You can check a doctor's registration on the National Medical Commission's Indian Medical Register."}
                </Row>
                <Row label="Qualifications">{d.qualifications ?? "Not listed"}</Row>
                <Row label="Listing information" source={d.data_source}>{d.kind[0].toUpperCase() + d.kind.slice(1)}{d.opening_hours ? ` · Hours: ${d.opening_hours}` : ""}</Row>
                <Row label="Patient reviews" source={d.rating?.source}>{d.rating ? <>★ {d.rating.value.toFixed(1)} from {d.rating.count} reviews {d.rating.source_url && <a href={d.rating.source_url} target="_blank" rel="noreferrer" className="text-brand-700 underline">Read reviews</a>}</> : "No ratings available from the enabled directories."}</Row>
                <Row label="Consultation fee" source={d.fee?.source}>{d.fee ? `₹${d.fee.amount}` : "Not listed — ask the clinic"}</Row>
                <Row label="Address">{d.address ?? "Not listed"} {d.map_url && <a href={d.map_url} target="_blank" rel="noreferrer" className="text-brand-700 underline">Open map</a>}</Row>
                <Row label="Contact">{d.phone ? <a href={`tel:${d.phone.replace(/\s/g, "")}`} className="text-brand-700 underline">{d.phone}</a> : "No phone listed"}{d.website && <> · <a href={d.website} target="_blank" rel="noreferrer" className="text-brand-700 underline">Website</a></>}</Row>
                <Row label="Appointment slots">{d.availability.note}</Row>
              </dl>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to="book" params={{ id: d.id }} className="inline-flex min-h-11 items-center rounded-xl bg-brand-700 px-5 font-semibold text-white">Book an appointment</Link>
                <Button variant="secondary" onClick={toggleSave}>{saved ? "Saved ✓" : "Save doctor"}</Button>
              </div>
              {msg && <p className="mt-2 text-sm text-ink-soft" role="status">{msg}</p>}
              {d.attribution && <p className="mt-3 text-xs text-ink-faint">{d.attribution}</p>}
            </Card>
            <DoctorMap center={[d.lat, d.lon]} doctors={[d]} tiles={!IS_DEMO_BUILD} height={320} />
          </div>
        </>
      )}
    </AppShell>
  );
}

export function Book() {
  const nav = useNav();
  const { d, error } = useDoctor(nav.params.id);
  const [slots, setSlots] = useState<{ live: boolean; slots: string[]; note: string; booking_url: string | null; phone: string | null } | null>(null);
  const [form, setForm] = useState({ date: todayLocal(), time: "10:00", consult_type: "in_person", channel: "external_link", notes: "", booked: false, reminders: true });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<Appointment | null>(null);
  useEffect(() => { if (d) api.slots(d.id).then(setSlots).catch(() => undefined); }, [d]);

  async function submit() {
    setBusy(true); setErr("");
    try {
      setDone(await api.createAppointment({ doctor_id: d!.id, appointment_date: form.date, appointment_time: form.time, consult_type: form.consult_type, booking_channel: form.channel, user_confirms_booked_with_clinic: form.booked, notes: form.notes || undefined, reminders: form.reminders }));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <AppShell>
      {error && <Alert tone="error">{error}</Alert>}
      {!d && !error && <Loading />}
      {d && !done && (
        <>
          <H1 sub={d.address ?? undefined}>Book with {d.name}</H1>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="text-lg font-semibold">1. Book the slot with the clinic</h2>
              {slots?.live ? (
                <p className="mt-2">Choose an available slot below.</p>
              ) : (
                <>
                  <Alert tone="warn" title="Live slots are not available for this clinic">
                    No verified booking system is connected, so MediAssist will not show times as available. Book directly with the clinic, then record it here for reminders.
                  </Alert>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {slots?.booking_url && <a href={slots.booking_url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-xl bg-brand-700 px-4 font-semibold text-white">Open clinic website</a>}
                    {slots?.phone && <a href={`tel:${slots.phone.replace(/\s/g, "")}`} className="inline-flex min-h-11 items-center rounded-xl border border-brand-200 px-4 font-semibold text-brand-800">Call {slots.phone}</a>}
                    {!slots?.booking_url && !slots?.phone && <p className="text-[15px] text-ink-soft">This listing has no website or phone number. Visit the clinic or try another listing.</p>}
                  </div>
                </>
              )}
            </Card>
            <Card>
              <h2 className="text-lg font-semibold">2. Record your appointment</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div><Label htmlFor="bdate">Date</Label><Input id="bdate" type="date" min={todayLocal()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
                <div><Label htmlFor="btime">Time agreed with the clinic</Label><Input id="btime" type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></div>
                <div><Label htmlFor="btype">Consultation</Label><Select id="btype" value={form.consult_type} onChange={(e) => setForm({ ...form, consult_type: e.target.value })}><option value="in_person">In person</option><option value="online">Online</option></Select></div>
                <div><Label htmlFor="bch">Booked by</Label><Select id="bch" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}><option value="external_link">Clinic website / booking link</option><option value="phone">Phone call</option></Select></div>
              </div>
              <div className="mt-3"><Label htmlFor="bnotes" hint="(optional)">Notes</Label><Textarea id="bnotes" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
              <div className="mt-3">
                <Check id="booked" checked={form.booked} onChange={(v) => setForm({ ...form, booked: v })}>I have booked this time with the clinic.</Check>
                <Check id="rem" checked={form.reminders} onChange={(v) => setForm({ ...form, reminders: v })}>Remind me a day before and 2 hours before.</Check>
              </div>
              {err && <div className="mt-3"><Alert tone="error">{err}</Alert></div>}
              <Button className="mt-3 w-full" disabled={!form.booked} loading={busy} onClick={submit}>Save appointment</Button>
            </Card>
          </div>
        </>
      )}
      {done && (
        <div className="mx-auto max-w-lg">
          <H1>Appointment saved</H1>
          <Card>
            <p className="text-lg font-semibold">{done.doctor.name}</p>
            <p className="text-ink-soft">{fmtDate(done.date)} at {done.time} · {done.consult_type === "online" ? "Online" : "In person"}</p>
            <p className="mt-3 text-sm text-ink-soft">{done.label}</p>
            <div className="mt-4 flex gap-2"><Link to="appointments" className="inline-flex min-h-11 items-center rounded-xl bg-brand-700 px-4 font-semibold text-white">View appointments</Link></div>
          </Card>
        </div>
      )}
    </AppShell>
  );
}

export function Appointments() {
  const [list, setList] = useState<Appointment[] | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<{ id: string; date: string; time: string } | null>(null);
  const [info, setInfo] = useState("");
  const load = () => api.appointments().then(setList).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  const today = todayLocal();

  async function cancel(id: string) {
    try { const r = await api.cancelAppointment(id); setInfo(r.reminder); load(); } catch (e) { setError((e as Error).message); }
  }
  async function save() {
    if (!edit) return;
    try { await api.reschedule(edit.id, edit.date, edit.time); setEdit(null); setInfo("Updated. Make sure the clinic has the same new time."); load(); } catch (e) { setError((e as Error).message); }
  }
  const upcoming = (list ?? []).filter((a) => a.status === "scheduled" && a.date >= today);
  const past = (list ?? []).filter((a) => !(a.status === "scheduled" && a.date >= today));

  const item = (a: Appointment) => (
    <li key={a.id} className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="font-semibold text-ink">{a.doctor.name}</p><p className="text-[15px] text-ink-soft">{fmtDate(a.date)} · {a.time} · {a.consult_type === "online" ? "Online" : "In person"}</p>
          <p className="text-xs text-ink-faint">{a.label}</p></div>
        <Badge tone={a.status === "scheduled" ? "good" : a.status === "cancelled" ? "warn" : "neutral"}>{a.status}</Badge>
      </div>
      {a.status === "scheduled" && a.date >= today && (
        edit?.id === a.id ? (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div><Label htmlFor={`d-${a.id}`}>New date</Label><Input id={`d-${a.id}`} type="date" min={today} value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} /></div>
            <div><Label htmlFor={`t-${a.id}`}>New time</Label><Input id={`t-${a.id}`} type="time" value={edit.time} onChange={(e) => setEdit({ ...edit, time: e.target.value })} /></div>
            <Button onClick={save}>Save (already changed with clinic)</Button><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button>
          </div>
        ) : (
          <div className="mt-2 flex flex-wrap gap-1">
            <Button variant="ghost" onClick={() => setEdit({ id: a.id, date: a.date, time: a.time })}>Reschedule</Button>
            <Button variant="ghost" className="text-emergency" onClick={() => cancel(a.id)}>Cancel</Button>
            {a.doctor.phone && <a href={`tel:${a.doctor.phone.replace(/\s/g, "")}`} className="inline-flex min-h-11 items-center px-3 text-sm font-semibold text-brand-700">Call clinic</a>}
          </div>
        )
      )}
    </li>
  );

  return (
    <AppShell>
      <H1 sub="Appointments you booked with clinics, with reminders.">Appointments</H1>
      {error && <Alert tone="error">{error}</Alert>}
      {info && <div className="mb-4"><Alert tone="info">{info}</Alert></div>}
      {!list ? <Loading /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-0"><h2 className="p-4 pb-0 text-lg font-semibold">Upcoming</h2>
            {upcoming.length ? <ul className={cx("divide-y divide-line")}>{upcoming.map(item)}</ul> : <div className="p-4"><Empty title="No upcoming appointments"><Link to="doctors" className="font-semibold text-brand-700 underline">Find a doctor</Link></Empty></div>}
          </Card>
          <Card className="p-0"><h2 className="p-4 pb-0 text-lg font-semibold">History</h2>
            {past.length ? <ul className="divide-y divide-line">{past.map(item)}</ul> : <div className="p-4"><Empty title="No past appointments" /></div>}
          </Card>
        </div>
      )}
    </AppShell>
  );
}
