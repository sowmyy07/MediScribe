// Dictated text -> editable draft: parse, then match every name against the catalogue.
import "server-only";
import { matchDrug, matchTest, splitTestPhrase } from "@/lib/rx-parser/matcher";
import { parsePrescription } from "@/lib/rx-parser/parse";
import { readWithAI } from "@/lib/ai/read-prescription";
import type { DosePattern } from "@/lib/rx-parser/types";
import { type Draft, type DraftAction, type DraftMedicine, type DraftTest, newKey } from "./draft";
import { applyFixes, type WordFix } from "@/lib/stt/fixes";
import { activeFixes } from "@/lib/stt/learning";
import { usualFor } from "./habits";

const str = (v: number | undefined) => (v === undefined || v === 0 ? "" : String(v));
const doseStr = (d: DosePattern | undefined, slot: keyof DosePattern) => (d ? str(d[slot]) : "");

/**
 * fixes: the hospital's word fixes, when the caller already has them (the evaluation reads many texts).
 * ai: read with the AI reader (also writes the doctor's notes); the rule-based parser is used when it fails.
 */
export async function buildDraft(clinicId: string, text: string, fixes?: WordFix[], opts: { ai?: boolean } = {}): Promise<Draft> {
  // Words speech-to-text keeps mishearing are corrected first ("bede" -> "BD").
  const fixed = applyFixes(text, fixes ?? (await activeFixes(clinicId)));
  const ai = opts.ai ? await readWithAI(clinicId, fixed) : null;
  const parsed = ai?.parsed ?? parsePrescription(fixed);

  const medicines = await Promise.all(
    parsed.medicines.map(async (m): Promise<DraftMedicine> => {
      const match = await matchDrug(clinicId, m.drugText);
      // A low-confidence guess is shown as a suggestion, but not selected: the doctor must pick it.
      const selected = match.confidence === "exact" || match.confidence === "high" ? match.best : undefined;
      return {
        key: newKey(),
        heard: m.drugText,
        drugId: selected?.id ?? null,
        drugName: selected?.name ?? m.drugText,
        form: m.form ?? "",
        confidence: match.confidence,
        candidates: match.candidates.map(({ id, name }) => ({ id, name })),
        morning: doseStr(m.dose, "morning"),
        noon: doseStr(m.dose, "noon"),
        night: doseStr(m.dose, "night"),
        frequency: m.frequency ?? "",
        quantity: m.quantity ?? "",
        durationDays: str(m.durationDays),
        durationText: m.durationText ?? "",
        food: m.food ?? "",
      };
    }),
  );

  // Fill what was not said from the doctor's usual way of prescribing that drug, marked "usual".
  const usual = await usualFor(clinicId, [...new Set(medicines.flatMap((m) => (m.drugId ? [m.drugId] : [])))]);
  const filled = new Set<string>();
  for (const m of medicines) {
    const u = m.drugId ? usual.get(m.drugId) : undefined;
    if (!u) continue;
    const marks: string[] = [];
    if (u.dose && !m.frequency && !m.morning && !m.noon && !m.night) {
      Object.assign(m, u.dose);
      marks.push("dose");
      filled.add(m.heard);
    }
    if (u.days && !m.durationDays && !m.durationText) {
      Object.assign(m, u.days);
      marks.push("days");
    }
    if (u.food && !m.food) {
      m.food = u.food;
      marks.push("food");
    }
    if (marks.length) m.usual = marks;
  }
  const warnings = parsed.warnings.filter((w) => ![...filled].some((h) => w === `No dose given for "${h}"`));

  // "cbc esr" spoken without a comma -> "cbc", "esr"
  const testNames = (await Promise.all(parsed.tests.map((t) => splitTestPhrase(clinicId, t.testText)))).flat();

  const tests = await Promise.all(
    testNames.map(async (testText): Promise<DraftTest> => {
      const match = await matchTest(clinicId, testText);
      const selected = match.confidence === "exact" || match.confidence === "high" ? match.best : undefined;
      return {
        key: newKey(),
        heard: testText,
        testId: selected?.id ?? null,
        testName: selected?.name ?? testText,
        confidence: match.confidence,
        candidates: match.candidates.map(({ id, name }) => ({ id, name })),
      };
    }),
  );

  // "remove dolo 650" may name a medicine or a test; the screen removes what is on its list.
  const actions = await Promise.all(
    parsed.commands.map(async (c): Promise<DraftAction> => {
      if (c.kind === "repeat") {
        return { kind: "repeat", scope: c.scope, durationDays: str(c.durationDays), durationText: c.durationText ?? "" };
      }
      const [drug, test] = await Promise.all([matchDrug(clinicId, c.text), matchTest(clinicId, c.text)]);
      const sureId = (m: typeof drug) => (m.confidence === "exact" || m.confidence === "high" ? m.best?.id : undefined);
      return {
        kind: "remove",
        heard: c.text,
        drugIds: drug.candidates.map((x) => x.id),
        testIds: test.candidates.map((x) => x.id),
        sureDrugId: sureId(drug),
        sureTestId: sureId(test),
      };
    }),
  );

  return {
    medicines,
    tests,
    reviewAfterDays: str(parsed.reviewAfterDays),
    warnings,
    actions,
    clinicalNotes: ai?.notes ?? "",
    readBy: ai ? "ai" : "rules",
  };
}
