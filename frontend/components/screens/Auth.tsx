"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AppShell } from "../AppShell";
import { Alert, Button, Card, Check, H1, Input, Label } from "../ui";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/client";
import { Link, useNav, type Route } from "@/lib/nav";

const REQUIRED = ["terms", "privacy_notice", "health_data_processing"];

function useAfterLogin() {
  const nav = useNav();
  return () => {
    const next = nav.params.next as Route | undefined;
    nav.replace(next && next !== "login" && next !== "register" ? next : "dashboard");
  };
}

function GoogleButton({ consents, onError }: { consents?: Record<string, boolean>; onError: (m: string) => void }) {
  const { config, setUser } = useAuth();
  const ref = useRef<HTMLDivElement>(null);
  const done = useAfterLogin();
  useEffect(() => {
    if (!config?.google_sign_in || !config.google_client_id || !ref.current) return;
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => {
      const g = (window as unknown as { google?: { accounts: { id: { initialize: (o: object) => void; renderButton: (el: HTMLElement, o: object) => void } } } }).google;
      g?.accounts.id.initialize({
        client_id: config.google_client_id,
        callback: async (resp: { credential: string }) => {
          try { const r = await api.google(resp.credential, consents); setUser(r.user); done(); }
          catch (e) { onError((e as Error).message); }
        },
      });
      if (ref.current) g?.accounts.id.renderButton(ref.current, { theme: "outline", size: "large", width: 320, text: "continue_with" });
    };
    document.head.appendChild(s);
    return () => { s.remove(); };
  }, [config]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!config?.google_sign_in) return null;
  return <div className="mt-4 flex justify-center" ref={ref} />;
}

export function Login() {
  const { setUser, user, ready } = useAuth();
  const done = useAfterLogin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (ready && user) done(); }, [ready, user]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(""); setBusy(true);
    try { const r = await api.login(email, password); setUser(r.user); done(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <AppShell requireAuth={false}>
      <div className="mx-auto max-w-md">
        <H1 sub="Welcome back.">Sign in</H1>
        <Card>
          <form onSubmit={submit} className="space-y-4">
            {error && <Alert tone="error">{error}</Alert>}
            <div><Label htmlFor="email">Email</Label><Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div><Label htmlFor="password">Password</Label><Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
            <Button type="submit" loading={busy} className="w-full">Sign in</Button>
          </form>
          <GoogleButton onError={setError} />
          <p className="mt-5 text-center text-[15px] text-ink-soft">New here? <Link to="register" className="font-semibold text-brand-700 underline">Create an account</Link></p>
        </Card>
      </div>
    </AppShell>
  );
}

export function Register() {
  const { setUser, config } = useAuth();
  const done = useAfterLogin();
  const [form, setForm] = useState({ full_name: "", email: "", password: "" });
  const [consents, setConsents] = useState<Record<string, boolean>>({ terms: false, privacy_notice: false, health_data_processing: false, ai_processing: false, location: false, notifications: false });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (v: boolean) => setConsents((c) => ({ ...c, [k]: v }));
  const aiName = config?.ai.configured ? `${config.ai.provider === "gemini" ? "Google Gemini" : config.ai.provider === "claude" ? "Anthropic Claude" : config.ai.provider === "openai" ? "OpenAI" : config.ai.provider}` : "the configured AI provider";

  async function submit(e: FormEvent) {
    e.preventDefault(); setError("");
    if (REQUIRED.some((k) => !consents[k])) { setError("Please accept the three required items to create an account."); return; }
    setBusy(true);
    try { const r = await api.register({ ...form, consents }); setUser(r.user); done(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <AppShell requireAuth={false}>
      <div className="mx-auto max-w-xl">
        <H1 sub="It takes a minute. You can change your choices any time in Privacy settings.">Create your account</H1>
        <Card>
          <form onSubmit={submit} className="space-y-4">
            {error && <Alert tone="error">{error}</Alert>}
            <div><Label htmlFor="name" hint="(optional)">Your name</Label><Input id="name" autoComplete="name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
            <div><Label htmlFor="remail">Email</Label><Input id="remail" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><Label htmlFor="rpass" hint="(10+ characters, letters and numbers or symbols)">Password</Label><Input id="rpass" type="password" autoComplete="new-password" minLength={10} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>

            <fieldset className="rounded-xl border border-line p-4">
              <legend className="px-1 text-sm font-semibold text-ink">Required</legend>
              <Check id="c-terms" checked={consents.terms} onChange={set("terms")}>I agree to the terms of use, and understand MediAssist AI does not diagnose, prescribe or replace a doctor.</Check>
              <Check id="c-privacy" checked={consents.privacy_notice} onChange={set("privacy_notice")}>I have read the privacy notice (how my data is stored, for how long, and my rights under India&apos;s DPDP Act).</Check>
              <Check id="c-health" checked={consents.health_data_processing} onChange={set("health_data_processing")}>Store my health documents, encrypted, so I can view them later.</Check>
            </fieldset>
            <fieldset className="rounded-xl border border-line p-4">
              <legend className="px-1 text-sm font-semibold text-ink">Optional</legend>
              <Check id="c-ai" checked={consents.ai_processing} onChange={set("ai_processing")}>Send my documents to {aiName} to read and explain them. Without this, documents are stored but not analysed.</Check>
              <Check id="c-loc" checked={consents.location} onChange={set("location")}>Use my location, only when I search, to find nearby doctors. It is not stored.</Check>
              <Check id="c-notif" checked={consents.notifications} onChange={set("notifications")}>Send me reminders for follow-ups, tests and appointments.</Check>
            </fieldset>
            <Button type="submit" loading={busy} className="w-full">Create account</Button>
          </form>
          <GoogleButton consents={consents} onError={setError} />
          <p className="mt-5 text-center text-[15px] text-ink-soft">Already have an account? <Link to="login" className="font-semibold text-brand-700 underline">Sign in</Link></p>
        </Card>
      </div>
    </AppShell>
  );
}
