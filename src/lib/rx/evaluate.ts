// Runs every saved training example through the reader again and scores it against the doctor's
// corrected result. Shows how smart the reader is today, and exactly which sentences it still gets wrong.
import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { drugs, prescriptionItems, prescriptions, prescriptionTests } from "@/db/schema";
import { applyDictation } from "./apply";
import { activeFixes } from "@/lib/stt/learning";
import { buildDraft } from "./build-draft";
import { type Comparison, compareDraft, type Expected, type Field } from "./compare";

export interface ExampleResult extends Comparison {
  id: string;
  transcript: string;
  createdAt: Date;
}

export interface Evaluation {
  results: ExampleResult[];
  passed: number;
  score: Comparison["score"];
}

const numStr = (v: string | null) => (v === null || Number(v) === 0 ? "" : String(Number(v)));
const empty = () => ({ medicines: [], tests: [], reviewAfterDays: "", warnings: [] });

export async function examples(clinicId: string, limit: number) {
  const rxs = await db
    .select()
    .from(prescriptions)
    .where(and(eq(prescriptions.clinicId, clinicId), eq(prescriptions.status, "example")))
    .orderBy(desc(prescriptions.createdAt))
    .limit(limit);
  const ids = rxs.map((r) => r.id);
  if (!ids.length) return [];
  const items = await db
    .select({ item: prescriptionItems, name: drugs.brandName })
    .from(prescriptionItems)
    .leftJoin(drugs, eq(drugs.id, prescriptionItems.drugId))
    .where(inArray(prescriptionItems.prescriptionId, ids))
    .orderBy(prescriptionItems.sortOrder);
  const tests = await db.select().from(prescriptionTests).where(inArray(prescriptionTests.prescriptionId, ids)).orderBy(prescriptionTests.sortOrder);

  return rxs.map((rx) => {
    const expected: Expected = {
      medicines: items
        .filter((i) => i.item.prescriptionId === rx.id)
        .map(({ item, name }) => ({
          drugId: item.drugId,
          name: name ?? item.drugText,
          morning: numStr(item.doseMorning),
          noon: numStr(item.doseNoon),
          night: numStr(item.doseNight),
          frequency: item.frequency ?? "",
          durationDays: item.durationDays ? String(item.durationDays) : "",
          durationText: item.durationText ?? "",
          food: item.food ?? "",
        })),
      tests: tests.filter((t) => t.prescriptionId === rx.id).map((t) => ({ testId: t.testId, name: t.testText })),
      reviewAfterDays: rx.reviewAfterDays ? String(rx.reviewAfterDays) : "",
    };
    return { id: rx.id, transcript: rx.transcript ?? "", createdAt: rx.createdAt, expected };
  });
}

export async function evaluateExamples(clinicId: string, limit = 300): Promise<Evaluation> {
  const [list, fixes] = await Promise.all([examples(clinicId, limit), activeFixes(clinicId)]);
  const results: ExampleResult[] = [];
  for (const ex of list) {
    const got = applyDictation(empty(), await buildDraft(clinicId, ex.transcript, fixes)).draft;
    results.push({ id: ex.id, transcript: ex.transcript, createdAt: ex.createdAt, ...compareDraft(got, ex.expected) });
  }
  const score = Object.fromEntries(
    (["medicine", "dose", "days", "food", "test", "review"] as Field[]).map((f) => [
      f,
      results.reduce<[number, number]>((acc, r) => [acc[0] + r.score[f][0], acc[1] + r.score[f][1]], [0, 0]),
    ]),
  ) as Comparison["score"];
  return { results, passed: results.filter((r) => r.pass).length, score };
}
