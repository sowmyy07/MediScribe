// The doctor's usual way of prescribing each drug, learned from every confirmed prescription and
// training example: "Dolo 650" said with no dose gets his usual 1-0-1 x 5 days after food.
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { prescriptionItems, prescriptions } from "@/db/schema";

export interface UsualRow {
  drugId: string;
  morning: string; // "1", "" when 0
  noon: string;
  night: string;
  frequency: string;
  durationDays: string;
  durationText: string;
  food: string;
}

export interface Usual {
  dose?: Pick<UsualRow, "morning" | "noon" | "night" | "frequency">;
  days?: Pick<UsualRow, "durationDays" | "durationText">;
  food?: string;
}

/** Seen at least this many times, and more often than anything else, before it counts as "usual". */
export const MIN_SEEN = 2;

/** The most common value, or undefined when it is rare or tied. */
function mode<T>(values: T[], keyOf: (v: T) => string): T | undefined {
  const counts = new Map<string, { v: T; n: number }>();
  for (const v of values) {
    const k = keyOf(v);
    const c = counts.get(k) ?? { v, n: 0 };
    c.n++;
    counts.set(k, c);
  }
  const [first, second] = [...counts.values()].sort((a, b) => b.n - a.n);
  if (!first || first.n < MIN_SEEN || (second && second.n === first.n)) return undefined;
  return first.v;
}

/** Pure part, so it can be tested: rows of one drug -> its usual dose, duration and food. */
export function usualFrom(rows: UsualRow[]): Usual {
  const dose = mode(
    rows.filter((r) => r.frequency || r.morning || r.noon || r.night),
    (r) => `${r.morning}-${r.noon}-${r.night}-${r.frequency}`,
  );
  const days = mode(
    rows.filter((r) => r.durationDays || r.durationText),
    (r) => `${r.durationDays}|${r.durationText}`,
  );
  const food = mode(
    rows.filter((r) => r.food),
    (r) => r.food,
  );
  return {
    dose: dose && { morning: dose.morning, noon: dose.noon, night: dose.night, frequency: dose.frequency },
    days: days && { durationDays: days.durationDays, durationText: days.durationText },
    food: food?.food,
  };
}

const numStr = (v: string | null) => (v === null || Number(v) === 0 ? "" : String(Number(v)));

export async function usualFor(clinicId: string, drugIds: string[]): Promise<Map<string, Usual>> {
  const out = new Map<string, Usual>();
  if (!drugIds.length) return out;
  const rows = await db
    .select({ item: prescriptionItems })
    .from(prescriptionItems)
    .innerJoin(prescriptions, eq(prescriptions.id, prescriptionItems.prescriptionId))
    .where(
      and(
        eq(prescriptionItems.clinicId, clinicId),
        inArray(prescriptionItems.drugId, drugIds),
        inArray(prescriptions.status, ["confirmed", "example"]),
      ),
    )
    .orderBy(desc(prescriptions.createdAt))
    .limit(50 * drugIds.length); // recent habits matter most
  const byDrug = new Map<string, UsualRow[]>();
  for (const { item } of rows) {
    if (!item.drugId) continue;
    const list = byDrug.get(item.drugId) ?? [];
    list.push({
      drugId: item.drugId,
      morning: numStr(item.doseMorning),
      noon: numStr(item.doseNoon),
      night: numStr(item.doseNight),
      frequency: item.frequency ?? "",
      durationDays: item.durationDays ? String(item.durationDays) : "",
      durationText: item.durationText ?? "",
      food: item.food ?? "",
    });
    byDrug.set(item.drugId, list);
  }
  for (const [id, list] of byDrug) out.set(id, usualFrom(list));
  return out;
}
