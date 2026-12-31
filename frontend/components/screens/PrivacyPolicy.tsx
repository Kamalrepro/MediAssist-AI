"use client";
import { AppShell } from "../AppShell";
import { H1 } from "../ui";

// TEMPLATE. Replace the bracketed blanks and have a lawyer review this before publishing it or using it on Google Play.
const SECTIONS: [string, string[]][] = [
  ["Who we are", ["MediAssist AI is operated by [Company legal name], [registered address], India. Contact: [privacy email]. Grievance officer: [name, email, phone]."]],
  ["What we collect", [
    "Account details: email, name (optional), password (stored only as a secure hash).",
    "Health information you choose to add: prescriptions, lab reports, allergies, conditions, and the readings and explanations created from them.",
    "Appointments and reminders you record. Your location only at the moment you search for doctors; it is not stored.",
    "Security logs (sign-ins, uploads, deletions) without medical content.",
  ]],
  ["Why we use it", [
    "To store your documents, read and explain them, suggest next steps, find doctors and send reminders you ask for.",
    "Each use needs your consent, which you can withdraw in Privacy settings at any time.",
    "We never sell your data and never use your documents to train AI models.",
  ]],
  ["Who processes it", [
    "AI provider [Google Gemini / Anthropic / OpenAI — name the one in use] reads documents you send for analysis, under a paid service agreement that excludes training on your data.",
    "Hosting and database: [hosting providers and regions]. Email: [email provider]. Doctor listings come from OpenStreetMap; no personal data is sent to it.",
  ]],
  ["How we protect it", ["Encryption in transit (HTTPS) and at rest, including an extra layer of encryption for documents; access limited to you; audit logs; regular security testing."]],
  ["How long we keep it", ["Until you delete it or your account. Documents are kept at most [3 years] unless you delete them earlier. Security logs are kept for [period]."]],
  ["Your rights", [
    "See and download your data, correct it, delete documents or your whole account, and withdraw consent — all in the app under Profile → Privacy.",
    "To delete your account without the app, email [privacy email] from your registered address; we act within [timeframe].",
    "If you are not satisfied, contact our grievance officer, and you may complain to the Data Protection Board of India.",
  ]],
  ["Children", ["MediAssist AI is for adults aged 18 and over."]],
  ["Medical disclaimer", ["MediAssist AI explains documents written by your doctor. It does not diagnose, prescribe or replace a doctor. In an emergency call 112."]],
  ["Changes", ["We will tell you in the app before material changes take effect. Last updated: [date]."]],
];

export default function PrivacyPolicy() {
  return (
    <AppShell requireAuth={false}>
      <article className="mx-auto max-w-3xl">
        <H1 sub="How MediAssist AI handles your personal and health data.">Privacy policy</H1>
        <p className="mb-6 rounded-xl border border-urgent/20 bg-urgent-bg p-3 text-sm text-urgent">Template for review: the bracketed details must be completed and checked by a lawyer before launch.</p>
        {SECTIONS.map(([h, ps]) => (
          <section key={h} className="mb-6">
            <h2 className="text-xl font-semibold text-ink">{h}</h2>
            {ps.map((t, i) => <p key={i} className="mt-2 leading-relaxed text-ink-soft">{t}</p>)}
          </section>
        ))}
      </article>
    </AppShell>
  );
}
