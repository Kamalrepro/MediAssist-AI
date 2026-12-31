// node tests/insights.test.mjs — checks the schedule expansion never guesses.
import { build } from "esbuild";
const out = await build({ entryPoints: ["lib/insights.ts"], bundle: true, write: false, format: "esm", platform: "node" });
const { medicineSchedule } = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const F = (v) => ({ value: v ?? null, confidence: 1 });
const med = (d, f, i) => ({ name: F("x"), dosage_as_written: F(d), frequency_as_written: F(f), instructions_as_written: F(i), duration_as_written: F(null) });
const cases = [
  [med("1-0-1"), { slots: ["1", "", "1"], when: null }],
  [med("1-1-1", null, "after food"), { slots: ["1", "1", "1"], when: "after food" }],
  [med("0-0-1 x 5 days"), { slots: ["", "", "1"], when: null }],
  [med("½-0-½"), { slots: ["½", "", "½"], when: null }],
  [med(null, "OD", "before breakfast"), { slots: null, when: "Once a day, before food" }],
  [med("10 ml", "TDS"), { slots: null, when: "Three times a day" }],
  [med(null, "HS"), { slots: null, when: "At bedtime" }],
  [med("SOS"), { slots: null, when: "Only when needed" }],
  [med("as directed"), null],
  [med(null), null],
  [med("500 mg"), null],
];
let fail = 0;
for (const [m, want] of cases) {
  const got = medicineSchedule(m);
  if (JSON.stringify(got) !== JSON.stringify(want)) { fail++; console.log("FAIL", m.dosage_as_written.value, m.frequency_as_written.value, JSON.stringify(got), "!=", JSON.stringify(want)); }
}
console.log(`${cases.length - fail}/${cases.length} schedule cases pass`);
process.exit(fail ? 1 : 0);
