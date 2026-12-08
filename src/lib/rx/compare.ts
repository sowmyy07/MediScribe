// Compares what the reader made of a dictation with what the doctor confirmed. Pure, so it is testable.
import type { Draft } from "./draft";

export interface Expected {
  medicines: { drugId: string | null; name: string; morning: string; noon: string; night: string; frequency: string; durationDays: string; durationText: string; food: string }[];
  tests: { testId: string | null; name: string }[];
  reviewAfterDays: string;
}

export type Field = "medicine" | "dose" | "days" | "food" | "test" | "review";
export interface Comparison {
  pass: boolean;
  diffs: string[]; // "Dolo 650: dose 1-0-0, should be 1-0-1"
  score: Record<Field, [right: number, total: number]>;
}

const n = (v: string) => (v === "" ? 0 : Number(v));
const dose = (m: { morning: string; noon: string; night: string; frequency: string }) =>
  m.frequency || [m.morning, m.noon, m.night].map((v) => String(n(v))).join("-");
const days = (m: { durationDays: string; durationText: string }) => m.durationText || (m.durationDays ? `${m.durationDays} days` : "none");
const show = (v: string) => v || "none";

export function compareDraft(got: Draft, want: Expected): Comparison {
  const score: Comparison["score"] = { medicine: [0, 0], dose: [0, 0], days: [0, 0], food: [0, 0], test: [0, 0], review: [0, 0] };
  const diffs: string[] = [];
  const tick = (f: Field, ok: boolean) => {
    score[f][1]++;
    if (ok) score[f][0]++;
  };

  const used = new Set<number>();
  for (const w of want.medicines) {
    const i = got.medicines.findIndex((g, j) => !used.has(j) && g.drugId !== null && g.drugId === w.drugId);
    tick("medicine", i >= 0);
    if (i < 0) {
      diffs.push(`Missed ${w.name}`);
      continue;
    }
    used.add(i);
    const g = got.medicines[i];
    const checks: [Field, string, string][] = [
      ["dose", dose(g), dose(w)],
      ["days", days(g), days(w)],
      ["food", show(g.food).replace("_", " "), show(w.food).replace("_", " ")],
    ];
    for (const [f, a, b] of checks) {
      tick(f, a === b);
      if (a !== b) diffs.push(`${w.name}: ${f} ${a}, should be ${b}`);
    }
  }
  got.medicines.forEach((g, j) => {
    if (!used.has(j)) diffs.push(`Extra medicine "${g.drugId ? g.drugName : g.heard}"`);
  });

  const gotTests = new Set(got.tests.map((t) => t.testId).filter(Boolean));
  for (const w of want.tests) {
    const ok = w.testId !== null && gotTests.has(w.testId);
    tick("test", ok);
    if (!ok) diffs.push(`Missed test ${w.name}`);
  }
  const wantTests = new Set(want.tests.map((t) => t.testId));
  for (const t of got.tests) if (!t.testId || !wantTests.has(t.testId)) diffs.push(`Extra test "${t.testId ? t.testName : t.heard}"`);

  if (want.reviewAfterDays || got.reviewAfterDays) {
    const ok = n(got.reviewAfterDays) === n(want.reviewAfterDays);
    tick("review", ok);
    if (!ok) diffs.push(`Review after ${got.reviewAfterDays ? `${got.reviewAfterDays} days` : "none"}, should be ${want.reviewAfterDays ? `${want.reviewAfterDays} days` : "none"}`);
  }
  return { pass: diffs.length === 0, diffs, score };
}
