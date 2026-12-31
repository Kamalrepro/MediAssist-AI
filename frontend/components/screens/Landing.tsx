"use client";
import { AppShell } from "../AppShell";
import { Icon, IconTile } from "../ui";
import { Link } from "@/lib/nav";

const PILLARS = [
  { icon: "pill", t: "Prescription intelligence", d: "Not just reading: each medicine explained in plain words, a daily schedule from your doctor's shorthand, unclear entries flagged, and questions ready for your next visit." },
  { icon: "doctor", t: "Intelligent doctor matching", d: "Ranked by verified registration, rating quality, review volume, distance and real availability — and every result tells you why it was matched." },
  { icon: "record", t: "Your long-term health record", d: "Prescriptions, reports, visits and reminders on one timeline, encrypted, with your allergies checked against every new prescription." },
];

const PROMISES = [
  ["Never prescribes", "It never suggests, stops or changes a medicine or dose."],
  ["Never guesses a dose", "Missing or unclear details are flagged for your doctor, not filled in."],
  ["Emergency rules, not AI", "Danger signs are checked by fixed rules that send you to 112."],
  ["Your data, your control", "Encrypted, consent for each use, export or delete any time."],
];

const STEPS = [
  ["Upload or photograph", "Printed or handwritten prescriptions and lab reports, as a photo or PDF."],
  ["Check what was read", "You confirm every medicine, dose and date. Nothing is guessed."],
  ["Understand it simply", "Plain-language explanations with sources, and what to ask your doctor."],
  ["Know the next step", "Follow-ups, tests, reminders, and the right doctor nearby."],
];

function PhoneMock() {
  return (
    <div className="relative mx-auto w-[300px] sm:w-[330px]" aria-label="Preview of the app explaining a prescription">
      <div className="rounded-[2.2rem] border border-white/15 bg-brand-950 p-2.5 shadow-lift">
        <div className="overflow-hidden rounded-[1.7rem] bg-sky-50">
          <div className="flex items-center justify-between bg-white px-4 py-3"><span className="font-display text-sm font-semibold text-ink">Prescription analysis</span><span className="rounded-full bg-routine-bg px-2 py-0.5 text-[11px] font-semibold text-routine">Routine</span></div>
          <div className="space-y-2.5 p-3">
            <div className="rounded-2xl bg-white p-3 shadow-card">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Your schedule, as written</p>
              <div className="mt-2 grid grid-cols-4 gap-1 text-center text-[11px]">
                {["", "Morning", "Afternoon", "Night"].map((h) => <span key={h} className="font-semibold text-ink-soft">{h}</span>)}
                <span className="text-left font-medium text-ink">Paracetamol</span><span className="rounded bg-brand-50 font-semibold text-brand-800">1</span><span className="text-ink-faint">—</span><span className="rounded bg-brand-50 font-semibold text-brand-800">1</span>
                <span className="text-left font-medium text-ink">Pantoprazole</span><span className="col-span-3 rounded bg-sky-50 text-ink-soft">Once a day · before breakfast</span>
              </div>
            </div>
            <div className="rounded-2xl bg-white p-3 shadow-card">
              <p className="text-[13px] font-semibold text-ink">Paracetamol 500 mg</p>
              <p className="mt-0.5 text-[12px] text-ink-soft">Commonly used for fever and pain. For 5 days.</p>
              <p className="mt-1.5 text-[11px] text-ink-faint">Source: US FDA drug label</p>
            </div>
            <div className="rounded-2xl border border-urgent/20 bg-urgent-bg p-3">
              <p className="text-[12px] font-semibold text-urgent">Ask your doctor</p>
              <p className="text-[12px] text-ink">Pantoprazole: no duration written.</p>
            </div>
            <div className="flex items-center justify-between rounded-2xl bg-brand-700 p-3 text-white">
              <span className="text-[12px] font-semibold">Find a general physician nearby</span><span aria-hidden>→</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  return (
    <AppShell requireAuth={false} bleed>
      <section className="bg-gradient-to-br from-brand-800 via-brand-700 to-brand-600 text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 md:grid-cols-[1.1fr_1fr] md:py-20">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm font-medium text-brand-100"><span className="h-2 w-2 rounded-full bg-brand-300" />For patients and families in India · launching first in Kolkata</p>
            <h1 className="mt-5 font-display text-[40px] font-semibold leading-[1.05] sm:text-[54px]">Understand your prescription. Know what to do next.</h1>
            <p className="mt-5 max-w-xl text-lg text-brand-100">
              MediAssist AI reads your prescription or lab report, explains each medicine in plain language, flags anything unclear for your doctor, and helps you find the right doctor nearby.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="register" className="inline-flex min-h-12 items-center rounded-xl bg-white px-6 text-base font-semibold text-brand-900 shadow-lift hover:bg-brand-50">Create a free account</Link>
              <Link to="login" className="inline-flex min-h-12 items-center rounded-xl border border-white/25 px-6 text-base font-semibold text-white hover:bg-white/10">Sign in</Link>
            </div>
            <p className="mt-5 text-sm text-brand-200">Not a medical device. Does not diagnose. Always follow your doctor&apos;s advice.</p>
          </div>
          <PhoneMock />
        </div>
      </section>

      <section className="border-b border-line bg-white">
        <ul className="mx-auto grid max-w-6xl gap-x-6 gap-y-3 px-4 py-6 sm:grid-cols-2 lg:grid-cols-4">
          {PROMISES.map(([t, d]) => (
            <li key={t} className="flex items-start gap-3"><span className="mt-0.5 text-brand-600"><Icon name="check" size={20} /></span><span><span className="block font-semibold text-ink">{t}</span><span className="text-sm text-ink-soft">{d}</span></span></li>
          ))}
        </ul>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="font-display text-3xl font-semibold text-ink">More than a reader</h2>
        <p className="mt-2 max-w-2xl text-ink-soft">Three things that make MediAssist useful between doctor visits.</p>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {PILLARS.map((p) => (
            <article key={p.t} className="rounded-2xl border border-line bg-white p-6 shadow-card">
              <IconTile name={p.icon} />
              <h3 className="mt-4 text-lg font-semibold text-ink">{p.t}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{p.d}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="font-display text-3xl font-semibold text-ink">How it works</h2>
          <ol className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="relative">
                <span className="font-display text-5xl font-semibold text-brand-100">{i + 1}</span>
                <p className="mt-1 font-semibold text-ink">{t}</p>
                <p className="mt-1 text-[15px] text-ink-soft">{d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14">
        <div className="grid items-center gap-6 rounded-2xl bg-gradient-to-br from-brand-800 to-brand-600 p-8 text-white md:grid-cols-[1fr_auto] md:p-10">
          <div>
            <h2 className="font-display text-2xl font-semibold">Built to be safe first</h2>
            <p className="mt-2 max-w-2xl text-brand-100">Emergency signs are checked by fixed rules, every dose comes from your own document, and side effects are shown only with a source. Your documents are encrypted and never used to train AI.</p>
          </div>
          <Link to="register" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-white px-6 font-semibold text-brand-900 hover:bg-brand-50">Get started free</Link>
        </div>
      </section>
    </AppShell>
  );
}
