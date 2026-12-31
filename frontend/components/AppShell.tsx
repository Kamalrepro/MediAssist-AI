"use client";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { Link, useNav, type Route } from "@/lib/nav";
import { Icon, cx } from "./ui";

const NAV: { to: Route; label: string; short: string; icon: string }[] = [
  { to: "dashboard", label: "Home", short: "Home", icon: "home" },
  { to: "upload", label: "Upload", short: "Upload", icon: "upload" },
  { to: "doctors", label: "Doctors", short: "Doctors", icon: "doctor" },
  { to: "appointments", label: "Appointments", short: "Visits", icon: "calendar" },
  { to: "record", label: "Health record", short: "Record", icon: "record" },
];

export function Logo({ light }: { light?: boolean }) {
  return (
    <span className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
      <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="10" fill={light ? "#fff" : "#1a4bb0"} />
        <path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill={light ? "#1a4bb0" : "#fff"} />
        <circle cx="24.5" cy="7.5" r="3" fill="#8bb8ff" />
      </svg>
      <span className={cx("font-display text-[17px] font-semibold sm:text-[19px] tracking-tight", light ? "text-white" : "text-ink")}>
        MediAssist <span className={light ? "text-brand-300" : "text-brand-600"}>AI</span>
      </span>
    </span>
  );
}

export function DemoBanner() {
  const { config } = useAuth();
  if (!config?.demo_mode) return null;
  return (
    <div className="bg-urgent-bg px-4 py-2 text-center text-sm text-urgent">
      <strong>Demo with sample data.</strong> Do not upload real medical documents or personal health information.
      {config.demo_build && " Doctor listings here are fictional samples."}
    </div>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-line bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-sm text-ink-soft">
        <p>Medical emergency? Call <a href="tel:112" className="font-semibold text-emergency underline">112</a> (India). MediAssist AI explains documents; it does not diagnose or replace a doctor.</p>
        <nav className="flex gap-4" aria-label="Legal">
          <Link to="privacy-policy" className="font-medium text-ink-soft underline-offset-2 hover:text-ink hover:underline">Privacy policy</Link>
        </nav>
      </div>
    </footer>
  );
}

export function AppShell({ children, requireAuth = true, bleed = false }: { children: ReactNode; requireAuth?: boolean; bleed?: boolean }) {
  const { user, ready, logout } = useAuth();
  const nav = useNav();
  useEffect(() => {
    if (requireAuth && ready && !user) nav.replace("login", { next: nav.current });
  }, [requireAuth, ready, user]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex min-h-screen flex-col bg-sky-50">
      <DemoBanner />
      <header className="sticky top-0 z-30 border-b border-line/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <Link to={user ? "dashboard" : ""} ariaLabel="MediAssist AI home"><Logo /></Link>
          {user && (
            <nav className="hidden items-center gap-0.5 md:flex" aria-label="Main">
              {NAV.map((n) => (
                <Link key={n.to} to={n.to} className={cx("flex items-center gap-1.5 rounded-xl px-3 py-2 text-[15px] font-medium transition",
                  nav.current === n.to ? "bg-brand-50 text-brand-800" : "text-ink-soft hover:bg-sky-50 hover:text-ink")}>
                  <Icon name={n.icon} size={18} />{n.label}
                </Link>
              ))}
            </nav>
          )}
          <div className="flex items-center gap-2">
            {user ? (
              <>
                {user.role === "admin" && <Link to="admin" className="hidden rounded-lg px-3 py-2 text-sm font-medium text-ink-soft hover:text-ink sm:block">Admin</Link>}
                <Link to="profile" className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-700 font-semibold text-white ring-4 ring-brand-50" ariaLabel="Profile and settings">
                  {(user.full_name || user.email)[0]?.toUpperCase()}
                </Link>
                <button onClick={() => logout().then(() => nav.go(""))} className="hidden min-h-11 rounded-lg px-3 text-sm font-medium text-ink-soft hover:text-ink sm:block">Sign out</button>
              </>
            ) : (
              <>
                <Link to="login" className="whitespace-nowrap rounded-lg px-2 py-2 text-[15px] font-medium text-ink-soft hover:text-ink sm:px-3">Sign in</Link>
                <Link to="register" className="whitespace-nowrap rounded-xl bg-brand-700 px-3 py-2 text-[15px] font-semibold text-white shadow-lift hover:bg-brand-800 sm:px-4 sm:py-2.5">Get started</Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main className={cx("w-full flex-1", bleed ? "pb-24 md:pb-0" : "mx-auto max-w-6xl px-4 pb-28 pt-6 md:pb-12")}>
        {requireAuth && (!ready || !user) ? null : children}
      </main>
      <Footer />
      {user && (
        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.to} to={n.to} className={cx("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", nav.current === n.to ? "text-brand-700" : "text-ink-faint")}>
              <span className={cx("flex h-7 w-12 items-center justify-center rounded-full", nav.current === n.to && "bg-brand-50")}><Icon name={n.icon} /></span>{n.short}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
