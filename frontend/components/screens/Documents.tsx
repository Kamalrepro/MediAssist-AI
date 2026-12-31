"use client";
import { useEffect, useState } from "react";
import { AppShell } from "../AppShell";
import { Alert, Button, Card, Empty, H1, Loading, UrgencyBadge, cx, fmtDate } from "../ui";
import { api } from "@/lib/client";
import { Link } from "@/lib/nav";
import type { DocumentMeta } from "@/lib/types";

export default function Documents() {
  const [docs, setDocs] = useState<DocumentMeta[] | null>(null);
  const [filter, setFilter] = useState<"all" | "prescription" | "report">("all");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ url: string; type: string } | null>(null);
  const load = () => api.documents().then(setDocs).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function remove(id: string) {
    try { await api.deleteDocument(id); setConfirm(null); load(); } catch (e) { setError((e as Error).message); }
  }
  async function open(id: string) {
    try {
      const b = await api.documentBlob(id);
      if (preview) URL.revokeObjectURL(preview.url);
      setPreview({ url: URL.createObjectURL(b), type: b.type });
    } catch (e) { setError((e as Error).message); }
  }
  const shown = (docs ?? []).filter((d) => filter === "all" || d.kind === filter);

  return (
    <AppShell>
      <H1 sub="Everything you have uploaded, stored encrypted. Deleting a document also deletes its analysis.">My records</H1>
      {error && <div className="mb-4"><Alert tone="error">{error}</Alert></div>}
      <div className="mb-4 flex flex-wrap gap-2" role="tablist">
        {(["all", "prescription", "report"] as const).map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
            className={cx("min-h-11 rounded-full border px-4 text-sm font-semibold", filter === f ? "border-brand-600 bg-brand-50 text-brand-800" : "border-line bg-white text-ink-soft")}>
            {f === "all" ? "All" : f === "prescription" ? "Prescriptions" : "Reports"}
          </button>
        ))}
        <Link to="upload" className="ml-auto inline-flex min-h-11 items-center rounded-xl bg-brand-700 px-4 text-sm font-semibold text-white">Upload</Link>
      </div>
      {preview && (
        <Card className="mb-4">
          <div className="mb-2 flex justify-between"><p className="font-semibold">Preview</p><button className="min-h-11 text-sm font-semibold text-brand-700" onClick={() => setPreview(null)}>Close</button></div>
          {preview.type.startsWith("image/") ? <img src={preview.url} alt="Uploaded document" className="max-h-[70vh] rounded-xl border border-line" /> : <p className="text-ink-soft">PDF stored securely. <a href={preview.url} target="_blank" rel="noreferrer" className="underline">Open PDF</a></p>}
        </Card>
      )}
      {!docs ? <Loading /> : shown.length === 0 ? <Empty title="No documents here yet" /> : (
        <Card className="p-0">
          <ul className="divide-y divide-line">{shown.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-ink">{d.filename}</p>
                <p className="text-sm text-ink-faint">{d.kind === "report" ? "Report" : "Prescription"} · {fmtDate(d.uploaded_at)} · {d.status}</p>
              </div>
              <UrgencyBadge level={d.urgency} />
              <div className="flex gap-1">
                {d.analysis_id && <Link to="analysis" params={{ id: d.analysis_id }} className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50">Analysis</Link>}
                <Button variant="ghost" onClick={() => open(d.id)}>View</Button>
                {confirm === d.id
                  ? <Button variant="danger" onClick={() => remove(d.id)}>Confirm delete</Button>
                  : <Button variant="ghost" className="text-emergency" onClick={() => setConfirm(d.id)}>Delete</Button>}
              </div>
            </li>))}</ul>
        </Card>
      )}
    </AppShell>
  );
}
