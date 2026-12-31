"use client";
import { useEffect, useState } from "react";
import { AppShell } from "../AppShell";
import { Alert, Button, Card, Check, H1, Input, Label, Loading, Select, Textarea, fmtDate } from "../ui";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/client";
import { Link, useNav } from "@/lib/nav";

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

export function Profile() {
  const { user, setUser, config } = useAuth();
  const [p, setP] = useState({ full_name: "", birth_year: "", gender: "", city: "", preferred_language: "en" });
  const [h, setH] = useState({ allergies: "", conditions: "", notes: "" });
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [pushMsg, setPushMsg] = useState("");

  useEffect(() => {
    api.me().then((m) => {
      setP({ full_name: m.full_name ?? "", birth_year: m.birth_year ? String(m.birth_year) : "", gender: m.gender ?? "", city: m.city ?? "", preferred_language: m.preferred_language || "en" });
      setH({ allergies: (m.health_profile?.allergies ?? []).join(", "), conditions: (m.health_profile?.conditions ?? []).join(", "), notes: m.health_profile?.notes ?? "" });
      setLoaded(true);
    }).catch((e) => setErr(e.message));
  }, []);

  async function save() {
    setMsg(""); setErr("");
    try {
      const u = await api.updateMe({ full_name: p.full_name || null, birth_year: p.birth_year ? Number(p.birth_year) : null, gender: p.gender || null, city: p.city || null, preferred_language: p.preferred_language });
      await api.updateHealth({ allergies: list(h.allergies), conditions: list(h.conditions), notes: h.notes || null });
      setUser({ ...user!, ...u }); setMsg("Saved");
    } catch (e) { setErr((e as Error).message); }
  }

  async function enablePush() {
    setPushMsg("");
    try {
      if (!config?.push_enabled || !config.vapid_public_key) { setPushMsg("Browser notifications are not configured on this server yet."); return; }
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) { setPushMsg("This browser does not support push notifications."); return; }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setPushMsg("Notifications were not allowed."); return; }
      const reg = await navigator.serviceWorker.ready;
      const key = Uint8Array.from(atob(config.vapid_public_key.replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - config.vapid_public_key.length % 4) % 4)), (c) => c.charCodeAt(0));
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      await api.subscribePush({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
      setPushMsg("Browser notifications are on.");
    } catch (e) { setPushMsg((e as Error).message); }
  }

  return (
    <AppShell>
      <H1 sub="Optional details help explanations and safety checks (for example, matching your allergies against prescribed medicines).">Profile and settings</H1>
      {!loaded && !err ? <Loading /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h2 className="mb-3 text-lg font-semibold">About you</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><Label htmlFor="pn">Name</Label><Input id="pn" value={p.full_name} onChange={(e) => setP({ ...p, full_name: e.target.value })} /></div>
              <div><Label htmlFor="py">Year of birth</Label><Input id="py" inputMode="numeric" maxLength={4} value={p.birth_year} onChange={(e) => setP({ ...p, birth_year: e.target.value.replace(/\D/g, "") })} /></div>
              <div><Label htmlFor="pg">Gender</Label><Select id="pg" value={p.gender} onChange={(e) => setP({ ...p, gender: e.target.value })}><option value="">Prefer not to say</option><option>Female</option><option>Male</option><option>Other</option></Select></div>
              <div><Label htmlFor="pc">City</Label><Input id="pc" value={p.city} onChange={(e) => setP({ ...p, city: e.target.value })} /></div>
              <div><Label htmlFor="pl">Language</Label><Select id="pl" value={p.preferred_language} onChange={(e) => setP({ ...p, preferred_language: e.target.value })}><option value="en">English</option><option value="hi" disabled>हिन्दी (coming soon)</option><option value="bn" disabled>বাংলা (coming soon)</option></Select></div>
            </div>
          </Card>
          <Card>
            <h2 className="mb-3 text-lg font-semibold">Health profile <span className="text-sm font-normal text-ink-faint">(optional, encrypted)</span></h2>
            <div className="space-y-3">
              <div><Label htmlFor="ha" hint="(comma-separated)">Allergies</Label><Input id="ha" value={h.allergies} placeholder="e.g. penicillin, sulfa" onChange={(e) => setH({ ...h, allergies: e.target.value })} /></div>
              <div><Label htmlFor="hc" hint="(comma-separated)">Long-term conditions</Label><Input id="hc" value={h.conditions} onChange={(e) => setH({ ...h, conditions: e.target.value })} /></div>
              <div><Label htmlFor="hn">Notes</Label><Textarea id="hn" rows={3} value={h.notes} onChange={(e) => setH({ ...h, notes: e.target.value })} /></div>
            </div>
          </Card>
          <div className="flex flex-wrap items-center gap-3 lg:col-span-2">
            <Button onClick={save}>Save changes</Button>
            {msg && <span role="status" className="text-routine">{msg}</span>}
            {err && <Alert tone="error">{err}</Alert>}
          </div>
          <Card>
            <h2 className="text-lg font-semibold">Notifications</h2>
            <p className="mt-1 text-[15px] text-ink-soft">Email reminders {config?.email_enabled ? "are available" : "are not configured on this server yet"}. Browser notifications work once the app is installed or open in a supported browser.</p>
            <Button variant="secondary" className="mt-3" onClick={enablePush}>Turn on browser notifications</Button>
            {pushMsg && <p className="mt-2 text-sm text-ink-soft" role="status">{pushMsg}</p>}
          </Card>
          <Card>
            <h2 className="text-lg font-semibold">Privacy</h2>
            <p className="mt-1 text-[15px] text-ink-soft">Manage consent, download your data or delete your account.</p>
            <Link to="privacy" className="mt-3 inline-flex min-h-11 items-center rounded-xl border border-brand-200 px-4 font-semibold text-brand-800">Privacy and consent</Link>
          </Card>
        </div>
      )}
    </AppShell>
  );
}

export function Privacy() {
  const { logout } = useAuth();
  const nav = useNav();
  const [c, setC] = useState<Awaited<ReturnType<typeof api.consents>> | null>(null);
  const [audit, setAudit] = useState<{ action: string; at: string }[]>([]);
  const [exported, setExported] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [err, setErr] = useState("");
  const load = () => { api.consents().then(setC).catch((e) => setErr(e.message)); api.myAudit().then(setAudit).catch(() => undefined); };
  useEffect(load, []);
  const required = new Set(["terms", "privacy_notice", "health_data_processing"]);

  async function toggle(purpose: string, granted: boolean) {
    try { await api.setConsent(purpose, granted); load(); } catch (e) { setErr((e as Error).message); }
  }
  async function doExport() {
    try { setExported(JSON.stringify(await api.exportData(), null, 2)); } catch (e) { setErr((e as Error).message); }
  }
  async function del() {
    try { await api.deleteAccount(); await logout(); nav.go(""); } catch (e) { setErr((e as Error).message); }
  }

  return (
    <AppShell>
      <H1 sub="Under India's Digital Personal Data Protection Act you can see, correct, export and erase your data, and withdraw consent at any time.">Privacy and consent</H1>
      {err && <div className="mb-4"><Alert tone="error">{err}</Alert></div>}
      {!c ? <Loading /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h2 className="text-lg font-semibold">Your choices</h2>
            <p className="text-sm text-ink-faint">Notice version {c.notice_version}</p>
            <div className="mt-3 divide-y divide-line">
              {c.purposes.map((p) => (
                <div key={p.purpose} className="py-2">
                  <Check id={`cons-${p.purpose}`} checked={p.granted} onChange={(v) => toggle(p.purpose, v)}>
                    {p.label}{required.has(p.purpose) && <span className="ml-1 text-xs text-ink-faint">(needed for an account)</span>}
                  </Check>
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm text-ink-soft">MediAssist never uses your documents to train AI models. Documents are encrypted at rest and deleted when you delete them or your account.</p>
          </Card>
          <Card>
            <h2 className="text-lg font-semibold">Download your data</h2>
            <p className="mt-1 text-[15px] text-ink-soft">Get everything we hold about you as JSON.</p>
            <Button variant="secondary" className="mt-3" onClick={doExport}>Prepare my data</Button>
            {exported && (
              <div className="mt-3">
                <Button variant="ghost" onClick={() => navigator.clipboard?.writeText(exported).catch(() => undefined)}>Copy</Button>
                <pre className="mt-2 max-h-64 overflow-auto rounded-xl bg-sky-50 p-3 text-xs">{exported}</pre>
              </div>
            )}
            <h2 className="mt-6 text-lg font-semibold text-emergency">Delete my account</h2>
            <p className="mt-1 text-[15px] text-ink-soft">Permanently deletes your profile, documents, analyses, appointments and reminders. This cannot be undone.</p>
            <Label htmlFor="del">Type DELETE to confirm</Label>
            <Input id="del" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
            <Button variant="danger" className="mt-3" disabled={confirmText !== "DELETE"} onClick={del}>Delete everything</Button>
          </Card>
          <Card className="lg:col-span-2">
            <h2 className="text-lg font-semibold">Recent activity on your account</h2>
            <ul className="mt-2 max-h-64 divide-y divide-line overflow-auto text-[15px]">
              {audit.map((a, i) => <li key={i} className="flex justify-between py-2"><span>{a.action}</span><span className="text-ink-faint">{fmtDate(a.at, true)}</span></li>)}
            </ul>
          </Card>
        </div>
      )}
    </AppShell>
  );
}

export function Admin() {
  const { user } = useAuth();
  const [stats, setStats] = useState<Record<string, unknown> | null>(null);
  const [logs, setLogs] = useState<Awaited<ReturnType<typeof api.adminAudit>>>([]);
  const [rules, setRules] = useState<Awaited<ReturnType<typeof api.adminRules>> | null>(null);
  const [v, setV] = useState({ doctor_id: "", doctor_name: "", registration_number: "", council: "", qualifications: "", consultation_fee_inr: "", booking_url: "", evidence_note: "" });
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    if (user?.role !== "admin") return;
    api.adminStats().then(setStats).catch((e) => setErr(e.message));
    api.adminAudit().then(setLogs).catch(() => undefined);
    api.adminRules().then(setRules).catch(() => undefined);
  }, [user]);
  if (user && user.role !== "admin") return <AppShell><Alert tone="error">Administrator access required.</Alert></AppShell>;

  async function verify() {
    setMsg(""); setErr("");
    try {
      await api.adminVerify({ ...v, consultation_fee_inr: v.consultation_fee_inr ? Number(v.consultation_fee_inr) : null, booking_url: v.booking_url || null, qualifications: v.qualifications || null });
      setMsg("Listing marked as verified.");
    } catch (e) { setErr((e as Error).message); }
  }

  return (
    <AppShell>
      <H1 sub="Usage, audit trail, red-flag rules and doctor verification.">Administration</H1>
      {err && <Alert tone="error">{err}</Alert>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold">Usage</h2>
          {stats ? <pre className="mt-2 overflow-auto rounded-xl bg-sky-50 p-3 text-sm">{JSON.stringify(stats, null, 2)}</pre> : <Loading />}
        </Card>
        <Card>
          <h2 className="text-lg font-semibold">Verify a doctor&apos;s registration</h2>
          <p className="text-sm text-ink-soft">Check the registration on the NMC Indian Medical Register or the state council&apos;s register first. Only then mark it verified.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {([["doctor_id", "Listing id (e.g. osm:node/123)"], ["doctor_name", "Doctor name"], ["registration_number", "Registration number"], ["council", "Medical council"], ["qualifications", "Qualifications"], ["consultation_fee_inr", "Fee (₹, as stated by clinic)"], ["booking_url", "Official booking URL (https)"], ["evidence_note", "Evidence note (where and when checked)"]] as const).map(([k, l]) => (
              <div key={k} className={k === "evidence_note" ? "sm:col-span-2" : ""}><Label htmlFor={`v-${k}`}>{l}</Label><Input id={`v-${k}`} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></div>
            ))}
          </div>
          <Button className="mt-3" onClick={verify}>Mark verified</Button>
          {msg && <p className="mt-2 text-routine" role="status">{msg}</p>}
        </Card>
        <Card>
          <h2 className="text-lg font-semibold">Red-flag rules</h2>
          {rules && <><p className="text-sm text-urgent">Version {rules.version}: {rules.status}</p>
            <ul className="mt-2 space-y-1 text-sm">{rules.symptom_rules.map((r) => <li key={r.id}><strong>{r.id}</strong> {r.label} — {r.level}</li>)}{rules.lab_rules.map((r) => <li key={r.id}><strong>{r.id}</strong> {r.label}</li>)}</ul></>}
        </Card>
        <Card>
          <h2 className="text-lg font-semibold">Audit log (latest)</h2>
          <ul className="mt-2 max-h-80 divide-y divide-line overflow-auto text-sm">{logs.map((l, i) => <li key={i} className="py-1.5"><strong>{l.action}</strong> · {fmtDate(l.at, true)} · {l.user_id?.slice(0, 8) ?? "—"} · {l.ip ?? ""}</li>)}</ul>
        </Card>
      </div>
    </AppShell>
  );
}
