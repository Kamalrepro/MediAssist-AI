// Small deterministic helpers that add explanation without adding facts.
import type { Doctor, ExtractedMedicine } from "./types";

/** Why a listing was matched, from its own fields only. */
export function matchReasons(d: Doctor, specialty?: string): { good: string[]; caveats: string[] } {
  const good: string[] = [], caveats: string[] = [];
  if (d.registration?.verified) good.push("Registration verified");
  else caveats.push("Registration not yet verified");
  if (specialty && specialty !== "Any") {
    if (d.specialties.includes(specialty)) good.push(`Lists ${specialty.toLowerCase()}`);
    else if (!d.specialties.length) caveats.push("Speciality not listed");
  }
  if (d.distance_km !== null) good.push(d.distance_km < 1 ? "Under 1 km away" : `${d.distance_km} km away`);
  if (d.rating) good.push(`Rated ${d.rating.value.toFixed(1)} from ${d.rating.count} reviews`);
  else caveats.push("No ratings available");
  if (d.availability.live) good.push("Live slots");
  else caveats.push("Availability unverified");
  if (d.phone || d.booking_url) good.push(d.booking_url ? "Has a booking link" : "Phone listed");
  return { good, caveats };
}

const ABBREV: [RegExp, string][] = [
  [/\b(od|qd|once daily|once a day)\b/i, "Once a day"],
  [/\b(bd|bid|twice daily|twice a day)\b/i, "Twice a day"],
  [/\b(tds|tid|thrice daily|three times a day)\b/i, "Three times a day"],
  [/\b(qid|qds|four times a day)\b/i, "Four times a day"],
  [/\b(hs|at bedtime)\b/i, "At bedtime"],
  [/\b(sos|prn|as needed|when needed|if required)\b/i, "Only when needed"],
  [/\b(stat)\b/i, "Immediately, once"],
];
const TIMING: [RegExp, string][] = [[/\b(ac|before (food|meals?|breakfast|lunch|dinner))\b/i, "before food"], [/\b(pc|after (food|meals?))\b/i, "after food"]];

/** Expands the standard shorthand a doctor wrote (1-0-1, OD, BD, HS…). Returns null when it is not standard,
 *  so nothing is ever guessed. */
export function medicineSchedule(m: ExtractedMedicine): { slots: [string, string, string] | null; when: string | null } | null {
  const text = [m.dosage_as_written.value, m.frequency_as_written.value, m.instructions_as_written.value].filter(Boolean).join(" ");
  if (!text) return null;
  const grid = text.match(/(?:^|\s)(\d(?:\/\d|\.5)?|½)\s*[-–]\s*(\d(?:\/\d|\.5)?|½)\s*[-–]\s*(\d(?:\/\d|\.5)?|½)(?=\s|$|x|×)/i);
  const timing = TIMING.find(([r]) => r.test(text))?.[1];
  if (grid) return { slots: [grid[1], grid[2], grid[3]].map((v) => (v === "0" ? "" : v)) as [string, string, string], when: timing ?? null };
  const freq = ABBREV.find(([r]) => r.test(text))?.[1];
  if (!freq) return null;
  return { slots: null, when: [freq, timing].filter(Boolean).join(", ") };
}
