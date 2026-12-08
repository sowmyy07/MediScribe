// Vitals reads. A vitals row with no prescription yet means the patient is waiting for the doctor.
import "server-only";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { patients, vitals } from "@/db/schema";
import { todayIn } from "@/lib/numbering";
import type { VitalKey, VitalValues } from "./ranges";

export type VitalsRow = typeof vitals.$inferSelect;
export interface VitalsEntry extends VitalValues {
  id: string;
  patientId: string;
  recordedBy: string | null;
  notes: string | null;
  tokenNo: number;
  visitDate: string;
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
    tokenNo: r.tokenNo,
    visitDate: r.visitDate,
    createdAt: r.createdAt,
  };
  for (const k of DECIMAL) e[k] = r[k] === null ? null : Number(r[k]);
  for (const k of INTS) e[k] = r[k] === null ? null : Number(r[k]);
  return e;
}

// "Today" in the hospital's own time zone.
const today = (tz: string) => eq(vitals.visitDate, todayIn(tz));

/** Today's vitals for this patient that no prescription has used yet: what the doctor sees on the patient screen. */
export async function openVitals(clinicId: string, patientId: string, tz: string): Promise<VitalsEntry | null> {
  const [row] = await db
    .select()
    .from(vitals)
    .where(and(eq(vitals.clinicId, clinicId), eq(vitals.patientId, patientId), isNull(vitals.prescriptionId), today(tz)))
    .orderBy(desc(vitals.createdAt))
    .limit(1);
  return row ? toEntry(row) : null;
}

export interface WaitingPatient {
  vitals: VitalsEntry;
  patient: { id: string; patientNo: number; name: string; ageYears: number | null; sex: string | null; phone: string | null };
}

/** Patients whose vitals were taken today and who have not been seen yet, first come first. */
export async function waitingList(clinicId: string, tz: string): Promise<WaitingPatient[]> {
  const rows = await db
    .select({
      v: vitals,
      p: { id: patients.id, patientNo: patients.patientNo, name: patients.name, ageYears: patients.ageYears, sex: patients.sex, phone: patients.phone },
    })
    .from(vitals)
    .innerJoin(patients, eq(patients.id, vitals.patientId))
    .where(and(eq(vitals.clinicId, clinicId), isNull(vitals.prescriptionId), today(tz)))
    .orderBy(asc(vitals.tokenNo));
  const seen = new Set<string>();
  return rows.filter((r) => !seen.has(r.p.id) && seen.add(r.p.id)).map((r) => ({ vitals: toEntry(r.v), patient: r.p }));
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
