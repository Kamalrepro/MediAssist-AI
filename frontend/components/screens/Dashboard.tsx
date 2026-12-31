"use client";
import { useEffect, useState } from "react";
import { AppShell } from "../AppShell";
import { Alert, Badge, Card, Empty, IconTile, Loading, UrgencyBadge, fmtDate } from "../ui";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/client";
import { Link } from "@/lib/nav";
import type { Dashboard as D } from "@/lib/types";

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-ink">{title}</h2>{action}
      </div>
      {children}
    </Card>
  );
}

export default function Dashboard() {
  const { user, config } = useAuth();
  const [data, setData] = useState<D | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api.dashboard().then(setData).catch((e) => setError(e.message)); }, []);

  const prescriptions = data?.documents.filter((d) => d.kind === "prescription") ?? [];
  const reports = data?.documents.filter((d) => d.kind === "report") ?? [];
  const latestUrgent = data?.documents.find((d) => d.urgency === "emergency" || d.urgency === "urgent");

  return (
    <AppShell>
      <section className="mb-5 overflow-hidden rounded-2xl bg-brand-900 p-6 text-white shadow-lift sm:p-8">
        <p className="text-sm text-brand-200">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1 className="mt-1 font-display text-[30px] font-semibold leading-tight sm:text-[36px]">Hello{user?.full_name ? `, ${user.full_name.split(" ")[0]}` : ""}</h1>
        <p className="mt-1 text-brand-100">Your prescriptions, reports, visits and reminders in one place.</p>
        {data && (
          <dl className="mt-6 grid grid-cols-3 gap-3">
            {[["Medicines", data.medicines.length], ["Upcoming visits", data.upcoming_appointments.length], ["Reminders", data.reminders.length]].map(([k, v]) => (
              <div key={k as string} className="rounded-xl bg-white/10 p-3"><dd className="font-display text-3xl font-semibold">{v}</dd><dt className="text-xs text-brand-100 sm:text-sm">{k}</dt></div>
            ))}
          </dl>
        )}
      </section>
      <nav aria-label="Quick actions" className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([["upload", "upload", "Upload a prescription or report", "Photo, scan or PDF", undefined], ["report", "upload", "Upload a lab report", "Results explained", "report"], ["doctor", "doctors", "Find a doctor", "Nearby, verified first", undefined], ["record", "record", "Health record", "Your full timeline", undefined]] as const).map(([icon, to, t, d, kind]) => (
          <Link key={t} to={to} params={kind ? { kind } : undefined} className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4 shadow-card transition hover:border-brand-200 hover:shadow-lift">
            <IconTile name={icon} /><span className="min-w-0"><span className="block font-semibold leading-tight text-ink">{t}</span><span className="text-sm text-ink-faint">{d}</span></span>
          </Link>
        ))}
      </nav>
      {error && <Alert tone="error">{error}</Alert>}
      {config && !config.ai.configured && <div className="mb-4"><Alert tone="warn" title="AI reading is not switched on for this server">Uploads are read with basic OCR only, and explanations are limited. An administrator needs to add an AI API key.</Alert></div>}
      {latestUrgent && (
        <div className="mb-4"><Alert tone={latestUrgent.urgency === "emergency" ? "emergency" : "warn"} title="One of your documents needs attention">
          <Link to="analysis" params={{ id: latestUrgent.analysis_id ?? undefined }} className="underline">Open {latestUrgent.filename}</Link>
        </Alert></div>
      )}
      {!data && !error ? <Loading /> : data && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Section title="Recent prescriptions" action={<Link to="documents" className="text-sm font-semibold text-brand-700">All records</Link>}>
              {prescriptions.length === 0 ? <Empty title="No prescriptions yet">Upload one to see it explained.</Empty> : (
                <ul className="divide-y divide-line">
                  {prescriptions.slice(0, 5).map((d) => (
                    <li key={d.id}><Link to="analysis" params={{ id: d.analysis_id ?? undefined }} className="flex items-center justify-between gap-3 py-3">
                      <span className="min-w-0"><span className="block truncate font-medium text-ink">{d.filename}</span><span className="text-sm text-ink-faint">{fmtDate(d.uploaded_at)}</span></span>
                      <UrgencyBadge level={d.urgency} />
                    </Link></li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title="Medical reports">
              {reports.length === 0 ? <Empty title="No reports yet">Upload a lab report to have each value explained.</Empty> : (
                <ul className="divide-y divide-line">
                  {reports.slice(0, 5).map((d) => (
                    <li key={d.id}><Link to="analysis" params={{ id: d.analysis_id ?? undefined }} className="flex items-center justify-between py-3">
                      <span className="truncate font-medium text-ink">{d.filename}</span><UrgencyBadge level={d.urgency} />
                    </Link></li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title="Your medicines" action={<span className="text-xs text-ink-faint">As written on your prescriptions</span>}>
              {data.medicines.length === 0 ? <Empty title="No medicines yet" /> : (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {data.medicines.map((m, i) => (
                    <li key={i}><Link to="analysis" params={{ id: m.analysis_id }} className="block rounded-xl border border-line p-3 hover:border-brand-200">
                      <span className="block font-medium text-ink">{m.name}</span><span className="text-sm text-ink-soft">{m.frequency || "Frequency not written"}</span>
                    </Link></li>
                  ))}
                </ul>
              )}
            </Section>
          </div>

          <div className="space-y-4">
            <Section title="Upcoming appointments" action={<Link to="appointments" className="text-sm font-semibold text-brand-700">All</Link>}>
              {data.upcoming_appointments.length === 0 ? <Empty title="Nothing booked"><Link to="doctors" className="font-semibold text-brand-700 underline">Find a doctor</Link></Empty> : (
                <ul className="space-y-3">{data.upcoming_appointments.map((a) => (
                  <li key={a.id} className="rounded-xl bg-brand-50 p-3">
                    <p className="font-semibold text-ink">{a.doctor.name}</p>
                    <p className="text-sm text-ink-soft">{fmtDate(a.date)} · {a.time} · {a.consult_type === "online" ? "Online" : "In person"}</p>
                  </li>))}</ul>
              )}
            </Section>
            <Section title="Reminders">
              {data.reminders.length === 0 ? <Empty title="No reminders" /> : (
                <ul className="space-y-2">{data.reminders.map((r) => (
                  <li key={r.id} className="flex items-start justify-between gap-2"><span className="text-[15px] text-ink">{r.title}</span><Badge>{fmtDate(r.due_at)}</Badge></li>))}</ul>
              )}
            </Section>
            <Section title="Saved doctors">
              {data.saved_doctors.length === 0 ? <Empty title="None saved yet" /> : (
                <ul className="space-y-2">{data.saved_doctors.map((d) => (
                  <li key={d.id}><Link to="doctor" params={{ id: d.id }} className="font-medium text-brand-700 underline">{d.name}</Link></li>))}</ul>
              )}
            </Section>
            <Section title="Previous consultations">
              {data.past_appointments.length === 0 ? <Empty title="None yet" /> : (
                <ul className="space-y-2 text-[15px]">{data.past_appointments.map((a) => (
                  <li key={a.id} className="flex justify-between gap-2"><span>{a.doctor.name}</span><span className="text-ink-faint">{fmtDate(a.date)}{a.status === "cancelled" ? " · cancelled" : ""}</span></li>))}</ul>
              )}
            </Section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
