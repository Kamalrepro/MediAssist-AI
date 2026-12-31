"use client";
import { useEffect, useState } from "react";
import { AppShell } from "../AppShell";
import { Alert, Badge, Card, Empty, H1, IconTile, Loading, UrgencyBadge, cx, fmtDate } from "../ui";
import { api } from "@/lib/client";
import { Link } from "@/lib/nav";
import type { Appointment, DocumentMeta } from "@/lib/types";

type Item =
  | { kind: "doc"; at: string; doc: DocumentMeta }
  | { kind: "appt"; at: string; appt: Appointment }
  | { kind: "reminder"; at: string; title: string; sent: boolean };

const FILTERS = [["all", "Everything"], ["doc", "Documents"], ["appt", "Visits"], ["reminder", "Reminders"]] as const;

export default function HealthRecord() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [health, setHealth] = useState<{ allergies?: string[]; conditions?: string[] }>({});
  const [meds, setMeds] = useState<{ name: string; analysis_id: string; frequency: string | null }[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api.documents(), api.appointments(), api.reminders(), api.me(), api.dashboard()])
      .then(([docs, appts, rems, me, dash]) => {
        const all: Item[] = [
          ...docs.map((d) => ({ kind: "doc" as const, at: d.uploaded_at, doc: d })),
          ...appts.map((a) => ({ kind: "appt" as const, at: `${a.date}T${a.time}:00`, appt: a })),
          ...rems.map((r) => ({ kind: "reminder" as const, at: r.due_at, title: r.title, sent: !!r.sent_at })),
        ].sort((a, b) => b.at.localeCompare(a.at));
        setItems(all); setHealth(me.health_profile || {}); setMeds(dash.medicines);
      })
      .catch((e) => setError(e.message));
  }, []);

  const shown = (items ?? []).filter((i) => filter === "all" || i.kind === filter);
  const groups: [string, Item[]][] = [];
  for (const it of shown) {
    const label = new Date(it.at).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
    const g = groups.find(([l]) => l === label);
    if (g) g[1].push(it); else groups.push([label, [it]]);
  }

  return (
    <AppShell>
      <H1 sub="Everything in one place, newest first. Your record is encrypted and only you can see it.">Health record</H1>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div>
          <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Filter">
            {FILTERS.map(([k, l]) => (
              <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
                className={cx("min-h-11 rounded-full border px-4 text-sm font-semibold", filter === k ? "border-brand-600 bg-brand-700 text-white" : "border-line bg-white text-ink-soft")}>{l}</button>
            ))}
          </div>
          {!items ? <Loading /> : groups.length === 0 ? <Empty title="Nothing here yet"><Link to="upload" className="font-semibold text-brand-700 underline">Upload your first prescription</Link></Empty> : (
            <div className="space-y-6">
              {groups.map(([label, list]) => (
                <section key={label}>
                  <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-faint">{label}</h2>
                  <ol className="relative space-y-3 border-l-2 border-brand-100 pl-5">
                    {list.map((it, i) => (
                      <li key={i} className="relative">
                        <span className="absolute -left-[27px] top-5 h-3 w-3 rounded-full border-2 border-white bg-brand-500" aria-hidden />
                        {it.kind === "doc" && (
                          <Link to="analysis" params={{ id: it.doc.analysis_id ?? undefined }} className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4 shadow-card hover:border-brand-200">
                            <IconTile name={it.doc.kind === "report" ? "report" : "file"} />
                            <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-ink">{it.doc.kind === "report" ? "Lab report" : "Prescription"} · {it.doc.filename}</span><span className="text-sm text-ink-faint">{fmtDate(it.at)} · {it.doc.status}</span></span>
                            <UrgencyBadge level={it.doc.urgency} />
                          </Link>
                        )}
                        {it.kind === "appt" && (
                          <div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4 shadow-card">
                            <IconTile name="calendar" tone="info" />
                            <span className="min-w-0 flex-1"><span className="block font-semibold text-ink">Visit · {it.appt.doctor.name}</span><span className="text-sm text-ink-faint">{fmtDate(it.appt.date)} at {it.appt.time} · {it.appt.consult_type === "online" ? "Online" : "In person"}</span></span>
                            <Badge tone={it.appt.status === "scheduled" ? "good" : "warn"}>{it.appt.status}</Badge>
                          </div>
                        )}
                        {it.kind === "reminder" && (
                          <div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4 shadow-card">
                            <IconTile name="bell" tone="urgent" />
                            <span className="min-w-0 flex-1"><span className="block font-semibold text-ink">{it.title}</span><span className="text-sm text-ink-faint">{fmtDate(it.at, true)}</span></span>
                            <Badge>{it.sent ? "sent" : "upcoming"}</Badge>
                          </div>
                        )}
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          )}
        </div>
        <aside className="space-y-4">
          <Card>
            <h2 className="font-semibold text-ink">Allergies</h2>
            <p className="mt-1 text-[15px] text-ink-soft">{health.allergies?.length ? health.allergies.join(", ") : "None recorded"}</p>
            <p className="mt-2 text-xs text-ink-faint">Checked against every new prescription.</p>
            <h2 className="mt-4 font-semibold text-ink">Long-term conditions</h2>
            <p className="mt-1 text-[15px] text-ink-soft">{health.conditions?.length ? health.conditions.join(", ") : "None recorded"}</p>
            <Link to="profile" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 underline">Edit health profile</Link>
          </Card>
          <Card>
            <h2 className="font-semibold text-ink">Medicines on record</h2>
            {meds.length === 0 ? <p className="mt-1 text-[15px] text-ink-soft">None yet</p> : (
              <ul className="mt-2 space-y-2">{meds.map((m, i) => (
                <li key={i}><Link to="analysis" params={{ id: m.analysis_id }} className="block rounded-xl bg-sky-50 px-3 py-2 hover:bg-brand-50"><span className="block font-medium text-ink">{m.name}</span><span className="text-sm text-ink-soft">{m.frequency || "Frequency not written"}</span></Link></li>
              ))}</ul>
            )}
          </Card>
          <Link to="documents" className="flex min-h-11 items-center justify-center rounded-xl border border-brand-200 bg-white font-semibold text-brand-800">Manage documents</Link>
        </aside>
      </div>
    </AppShell>
  );
}
