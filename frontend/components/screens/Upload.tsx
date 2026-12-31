"use client";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "../AppShell";
import { Alert, Button, Card, Check, H1, cx } from "../ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { api, IS_DEMO_BUILD } from "@/lib/client";
import { Link, useNav } from "@/lib/nav";

const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

export default function Upload() {
  const { config } = useAuth();
  const nav = useNav();
  const [kind, setKind] = useState<"prescription" | "report">(nav.params.kind === "report" ? "report" : "prescription");
  const [files, setFiles] = useState<File[]>([]);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<{ name: string; ok: boolean; msg: string; analysisId?: string }[]>([]);
  const [consents, setConsents] = useState<Record<string, boolean> | null>(null);
  const [drag, setDrag] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const maxMb = config?.max_upload_mb ?? 10;

  useEffect(() => { api.me().then((m) => setConsents(m.consents)).catch(() => undefined); }, []);

  function add(list: FileList | null) {
    if (!list) return;
    const next = Array.from(list).slice(0, 5);
    const bad = next.find((f) => f.size > maxMb * 1024 * 1024);
    if (bad) { setResults([{ name: bad.name, ok: false, msg: `Larger than ${maxMb} MB` }]); return; }
    setFiles((f) => [...f, ...next].slice(0, 5));
  }

  async function submit() {
    setBusy(true);
    const out: typeof results = [];
    for (const f of files) {
      try {
        const r = await api.upload(f, kind, ack);
        out.push({ name: f.name, ok: true, msg: "Uploaded", analysisId: r.analysis_id });
      } catch (e) {
        const err = e as ApiError;
        const dupId = (err.data as { detail?: { document_id?: string } })?.detail?.document_id;
        out.push({ name: f.name, ok: false, msg: err.message + (dupId ? " Open it from My records." : "") });
      }
    }
    setResults(out); setBusy(false); setFiles([]);
    const ok = out.filter((r) => r.ok);
    if (ok.length === 1 && out.length === 1) nav.go("analysis", { id: ok[0].analysisId });
  }

  const needsAck = !!config?.demo_mode;
  return (
    <AppShell>
      <H1 sub="Clear, well-lit photos of the whole page work best. Handwritten prescriptions are supported, but you will be asked to check what was read.">Upload a document</H1>
      {consents && !consents.ai_processing && (
        <div className="mb-4"><Alert tone="warn" title="AI analysis is turned off for your account">Your document will be stored securely but not read or explained. <Link to="privacy" className="underline">Turn on AI processing</Link> to get explanations.</Alert></div>
      )}
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <div role="radiogroup" aria-label="Document type" className="mb-4 grid grid-cols-2 gap-2">
            {(["prescription", "report"] as const).map((k) => (
              <button key={k} role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                className={cx("min-h-12 rounded-xl border text-[15px] font-semibold", kind === k ? "border-brand-600 bg-brand-50 text-brand-800" : "border-line text-ink-soft")}>
                {k === "prescription" ? "Prescription" : "Lab / medical report"}
              </button>
            ))}
          </div>
          <div
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
            className={cx("flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center", drag ? "border-brand-500 bg-brand-50" : "border-line bg-sky-50")}>
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#1f5bd0" strokeWidth="1.6" aria-hidden><path d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" /></svg>
            <p className="mt-3 font-semibold text-ink">Drop files here</p>
            <p className="text-sm text-ink-faint">JPEG, PNG, WebP or PDF · up to {maxMb} MB · up to 5 files</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button variant="secondary" onClick={() => pick.current?.click()}>Choose files</Button>
              <Button variant="secondary" onClick={() => camera.current?.click()}>Take a photo</Button>
            </div>
            {IS_DEMO_BUILD && (
              <button type="button" className="mt-3 min-h-11 text-sm font-semibold text-brand-700 underline" onClick={async () => {
                const b = await (await fetch("./sample-prescription.png")).blob();
                setFiles([new File([b], "sample-prescription.png", { type: "image/png" })]); setAck(true);
              }}>Use the sample prescription</button>
            )}
            {IS_DEMO_BUILD && (
              <button type="button" className="min-h-11 text-sm font-semibold text-brand-700 underline" onClick={async () => {
                const b = await (await fetch("./sample-lab-report.pdf")).blob();
                setKind("report"); setFiles([new File([b], "sample-lab-report.pdf", { type: "application/pdf" })]); setAck(true);
              }}>Use the sample lab report (PDF)</button>
            )}
            <input ref={pick} type="file" accept={ACCEPT} multiple hidden onChange={(e) => add(e.target.files)} aria-label="Choose files" />
            <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => add(e.target.files)} aria-label="Take a photo" />
          </div>

          {files.length > 0 && (
            <ul className="mt-4 space-y-2">{files.map((f, i) => (
              <li key={i} className="flex items-center justify-between rounded-xl border border-line px-3 py-2">
                <span className="truncate text-[15px]">{f.name} <span className="text-ink-faint">· {(f.size / 1024 / 1024).toFixed(1)} MB</span></span>
                <button className="min-h-11 px-2 text-sm font-semibold text-emergency" onClick={() => setFiles(files.filter((_, j) => j !== i))}>Remove</button>
              </li>))}</ul>
          )}
          {needsAck && <div className="mt-4"><Check id="ack" checked={ack} onChange={setAck}>This is a sample document, not a real person&apos;s medical record (required on this demo server).</Check></div>}
          <Button className="mt-4 w-full" disabled={!files.length || (needsAck && !ack)} loading={busy} onClick={submit}>
            Upload {files.length > 1 ? `${files.length} files` : ""} and read
          </Button>
          {results.length > 0 && (
            <ul className="mt-4 space-y-2">{results.map((r, i) => (
              <li key={i}><Alert tone={r.ok ? "success" : "error"} title={r.name}>
                {r.msg} {r.ok && r.analysisId && <Link to="analysis" params={{ id: r.analysisId }} className="underline">View</Link>}
              </Alert></li>))}</ul>
          )}
        </Card>
        <Card className="h-fit bg-brand-50">
          <h2 className="font-semibold text-ink">What happens next</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-[15px] text-ink-soft">
            <li>Your file is checked for safety, location data is removed from photos, and it is stored encrypted.</li>
            <li>AI reads the document. Nothing is explained until you check what it read.</li>
            <li>You get a plain-language explanation with sources, and suggested next steps.</li>
          </ol>
          <p className="mt-4 text-sm text-ink-faint">Do not use this in an emergency. Call 112.</p>
        </Card>
      </div>
    </AppShell>
  );
}
