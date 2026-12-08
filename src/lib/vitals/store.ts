// Vitals reads. Vitals belong to a visit (see src/lib/visits.ts) and are optional.
import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { vitals } from "@/db/schema";
import type { VitalKey, VitalValues } from "./ranges";

export type VitalsRow = typeof vitals.$inferSelect;
export interface VitalsEntry extends VitalValues {
  id: string;
  patientId: string;
  recordedBy: string | null;
  notes: string | null;
  visitId: string;
  createdAt: Date;
}

const DECIMAL: VitalKey[] = ["heightCm", "weightKg", "temperatureF"];
const INTS: VitalKey[] = ["pulse", "bpSystolic", "bpDiastolic", "spo2", "respRate", "sugarMgDl"];

export function toEntry(r: VitalsRow): VitalsEntry {
  const e: VitalsEntry = {
    id: r.id,
    patientId: r.patientId,
    recordedBy: r.recordedBy,
    notes: r.notes,
    visitId: r.visitId,
    createdAt: r.createdAt,
  };
  for (const k of DECIMAL) e[k] = r[k] === null ? null : Number(r[k]);
  for (const k of INTS) e[k] = r[k] === null ? null : Number(r[k]);
  return e;
}

/** The vitals taken for a visit, if any. */
export async function vitalsForVisit(visitId: string): Promise<VitalsEntry | null> {
  const [row] = await db.select().from(vitals).where(eq(vitals.visitId, visitId)).limit(1);
  return row ? toEntry(row) : null;
}

/** The vitals a prescription was written with (for the print and previous visits). */
export async function vitalsForPrescriptions(clinicId: string, prescriptionIds: string[]): Promise<Map<string, VitalsEntry>> {
  const out = new Map<string, VitalsEntry>();
  if (!prescriptionIds.length) return out;
  const rows = await db
    .select()
    .from(vitals)
    .where(and(eq(vitals.clinicId, clinicId), inArray(vitals.prescriptionId, prescriptionIds)))
    .orderBy(desc(vitals.createdAt));
  for (const r of rows) if (r.prescriptionId && !out.has(r.prescriptionId)) out.set(r.prescriptionId, toEntry(r));
  return out;
}
