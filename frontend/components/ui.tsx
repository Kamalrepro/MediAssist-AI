"use client";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import type { Urgency } from "@/lib/types";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Button({ variant = "primary", className, loading, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; loading?: boolean }) {
  const styles = {
    primary: "bg-brand-700 text-white hover:bg-brand-800 disabled:bg-brand-200",
    secondary: "bg-white text-brand-800 border border-brand-200 hover:bg-brand-50",
    ghost: "text-brand-700 hover:bg-brand-50",
    danger: "bg-emergency text-white hover:brightness-110",
  }[variant];
  return (
    <button {...p} disabled={p.disabled || loading}
      className={cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed", styles, className)}>
      {loading && <Spinner small />}{children}
    </button>
  );
}

export function Card({ children, className, as: Tag = "section" }: { children: ReactNode; className?: string; as?: "section" | "div" | "article" }) {
  return <Tag className={cx("rounded-2xl border border-line bg-white p-5 shadow-card", className)}>{children}</Tag>;
}

export function H1({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="font-display text-[30px] font-semibold leading-tight text-ink sm:text-[36px]">{children}</h1>
      {sub && <p className="mt-2 max-w-2xl text-ink-soft">{sub}</p>}
    </header>
  );
}

export function Label({ children, htmlFor, hint }: { children: ReactNode; htmlFor?: string; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-sm font-semibold text-ink">
      {children}{hint && <span className="ml-1 font-normal text-ink-faint">{hint}</span>}
    </label>
  );
}

const field = "w-full min-h-11 rounded-xl border border-line bg-white px-3 text-base text-ink placeholder:text-ink-faint focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(field, p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(field, p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(field, "py-2", p.className)} />;

export function Check({ id, checked, onChange, children, required }: { id: string; checked: boolean; onChange: (v: boolean) => void; children: ReactNode; required?: boolean }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 py-1.5 text-[15px] text-ink">
      <input id={id} type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-brand-700" checked={checked} required={required} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

export function Alert({ tone = "info", title, children }: { tone?: "info" | "warn" | "error" | "success" | "emergency"; title?: ReactNode; children?: ReactNode }) {
  const t = {
    info: "bg-info-bg text-info border-info/20",
    warn: "bg-urgent-bg text-urgent border-urgent/20",
    error: "bg-emergency-bg text-emergency border-emergency/20",
    emergency: "bg-emergency text-white border-emergency",
    success: "bg-routine-bg text-routine border-routine/20",
  }[tone];
  return (
    <div role={tone === "error" || tone === "emergency" ? "alert" : "status"} className={cx("rounded-xl border p-4 text-[15px]", t)}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={cx(!!title && "mt-1", "leading-relaxed")}>{children}</div>}
    </div>
  );
}

export function Spinner({ small }: { small?: boolean }) {
  return <span aria-hidden className={cx("inline-block animate-spin rounded-full border-2 border-current border-r-transparent", small ? "h-4 w-4" : "h-6 w-6")} />;
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return <div className="flex items-center gap-3 py-10 text-ink-soft" role="status"><Spinner /> {label}…</div>;
}

export const URGENCY: Record<Urgency, { label: string; cls: string; desc: string }> = {
  emergency: { label: "Emergency", cls: "bg-emergency text-white", desc: "Get emergency help now" },
  urgent: { label: "Urgent", cls: "bg-urgent-bg text-urgent", desc: "Get a medical assessment promptly" },
  routine: { label: "Routine", cls: "bg-routine-bg text-routine", desc: "Follow your doctor's plan" },
  informational: { label: "For information", cls: "bg-info-bg text-info", desc: "Nothing to act on now" },
};

export function UrgencyBadge({ level }: { level: Urgency | null | undefined }) {
  if (!level) return null;
  const u = URGENCY[level];
  return <span className={cx("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", u.cls)}>{u.label}</span>;
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "good" | "warn" | "info" }) {
  const t = { neutral: "bg-sky-50 text-ink-soft border-line", good: "bg-routine-bg text-routine border-routine/20", warn: "bg-urgent-bg text-urgent border-urgent/20", info: "bg-info-bg text-info border-info/20" }[tone];
  return <span className={cx("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold", t)}>{children}</span>;
}

export function Confidence({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const tone = value >= 0.8 ? "good" : value >= 0.6 ? "info" : "warn";
  return <Badge tone={tone}>{pct}% sure</Badge>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-sky-50 p-6 text-center">
      <p className="font-semibold text-ink">{title}</p>
      {children && <div className="mt-2 text-sm text-ink-soft">{children}</div>}
    </div>
  );
}

export function fmtDate(iso: string | null | undefined, withTime = false) {
  if (!iso) return "";
  const d = iso.length === 10 ? new Date(iso + "T00:00:00") : new Date(iso);
  return d.toLocaleString("en-IN", withTime ? { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short", year: "numeric" });
}

export function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export { cx };

const ICONS: Record<string, string> = {
  home: "M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z",
  upload: "M12 16V4m0 0l-4 4m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3",
  doctor: "M12 21s-7-6.2-7-11.5A7 7 0 0112 2.5a7 7 0 017 7C19 14.8 12 21 12 21zm0-8.5a3 3 0 100-6 3 3 0 000 6z",
  calendar: "M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z",
  record: "M12 8v4l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  file: "M7 3h7l5 5v12a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1zm7 0v5h5M9 13h6M9 17h6",
  report: "M4 19V5a1 1 0 011-1h14a1 1 0 011 1v14M4 19h16M8 15v-3m4 3V9m4 6v-5",
  pill: "M10.5 20.5l10-10a4.95 4.95 0 00-7-7l-10 10a4.95 4.95 0 007 7zM8.5 8.5l7 7",
  bell: "M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 00-4-5.7V5a2 2 0 10-4 0v.3A6 6 0 006 11v3.2a2 2 0 01-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9",
  shield: "M12 3l8 3v6c0 5-3.5 8.5-8 9-4.5-.5-8-4-8-9V6l8-3zm-3 9l2 2 4-4",
  spark: "M12 3v3m0 12v3m9-9h-3M6 12H3m14.4-6.4l-2.1 2.1M8.7 15.3l-2.1 2.1m0-10.8l2.1 2.1m6.6 6.6l2.1 2.1",
  lock: "M7 11V8a5 5 0 0110 0v3M6 11h12a1 1 0 011 1v8a1 1 0 01-1 1H6a1 1 0 01-1-1v-8a1 1 0 011-1z",
  check: "M5 12l4 4L19 7",
  alert: "M12 9v4m0 4h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z",
};

export function Icon({ name, size = 22, className }: { name: keyof typeof ICONS | string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d={ICONS[name] ?? ICONS.spark} />
    </svg>
  );
}

export function IconTile({ name, tone = "brand" }: { name: string; tone?: "brand" | "urgent" | "info" | "dark" }) {
  const t = { brand: "bg-brand-50 text-brand-700", urgent: "bg-urgent-bg text-urgent", info: "bg-info-bg text-info", dark: "bg-white/10 text-brand-300" }[tone];
  return <span className={cx("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", t)}><Icon name={name} /></span>;
}
