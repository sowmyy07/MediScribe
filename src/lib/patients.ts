// Patient reads used by the screens. Every query is limited to the current clinic.
import "server-only";
import { and, desc, eq, getTableColumns, ilike, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { drugs, patients, prescriptionItems, prescriptions, prescriptionTests } from "@/db/schema";
import { parsePatientCode } from "@/lib/clinic/branding";
import { type DraftMedicine, type DraftTest, newKey } from "@/lib/rx/draft";
import type { VitalValues } from "@/lib/vitals/ranges";
import { vitalsForPrescriptions } from "@/lib/vitals/store";

export type PatientRow = typeof patients.$inferSelect;
export type PatientListRow = PatientRow & { lastVisit: string | null; visits: number };

// Last confirmed visit and visit count, for the patient list.
const lastVisit = sql<string | null>`(select max(p.confirmed_at) from prescriptions p where p.patient_id = "patients"."id" and p.status = 'confirmed')`;
const visits = sql<number>`(select count(*)::int from prescriptions p where p.patient_id = "patients"."id" and p.status = 'confirmed')`;
const listColumns = { ...getTableColumns(patients), lastVisit, visits };

/** Phone digits search the phone number; anything else searches the name. */
/** Patient ID ("SC-0042", "42"), phone digits, or name. */
export async function searchPatients(clinicId: string, q: string, prefix: string): Promise<PatientListRow[]> {
  const term = q.trim();
  const digits = term.replace(/\D/g, "");
  const byPhone = digits.length >= 3 && digits.length === term.replace(/[\s+-]/g, "").length;
  const patientNo = parsePatientCode(term, prefix);
  const conditions = [
    patientNo !== null ? eq(patients.patientNo, patientNo) : undefined,
    byPhone ? ilike(patients.phone, `%${digits}%`) : undefined,
    !byPhone && patientNo === null ? or(ilike(patients.name, `%${term}%`), sql`similarity(${patients.name}, ${term}) > 0.3`) : undefined,
  ].filter((c) => c !== undefined);
  const where = or(...conditions);
  return db
    .select(listColumns)
    .from(patients)
    .where(and(eq(patients.clinicId, clinicId), where))
    .orderBy(desc(patients.createdAt))
    .limit(20);
}

/** Most recently seen first (a visit or being added). */
export async function recentPatients(clinicId: string): Promise<PatientListRow[]> {
  return db
    .select(listColumns)
    .from(patients)
    .where(eq(patients.clinicId, clinicId))
    .orderBy(sql`greatest(${lastVisit}, ${patients.createdAt}) desc`)
    .limit(15);
}

/** Today's numbers for the home screen, in the hospital's time zone. */
export async function todayStats(clinicId: string, timeZone: string) {
  const today = sql`(now() at time zone ${timeZone})::date`;
  const res = await db.execute<{ rx_today: number; patients_today: number; new_today: number; total: number }>(sql`
    select
      (select count(*)::int from prescriptions where clinic_id = ${clinicId} and status = 'confirmed'
         and (confirmed_at at time zone ${timeZone})::date = ${today}) as rx_today,
      (select count(distinct patient_id)::int from prescriptions where clinic_id = ${clinicId} and status = 'confirmed'
         and (confirmed_at at time zone ${timeZone})::date = ${today}) as patients_today,
      (select count(*)::int from patients where clinic_id = ${clinicId}
         and (created_at at time zone ${timeZone})::date = ${today}) as new_today,
      (select count(*)::int from patients where clinic_id = ${clinicId}) as total`);
  return res.rows[0];
}

export async function getPatient(clinicId: string, id: string): Promise<PatientRow | undefined> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
  const [row] = await db.select().from(patients).where(and(eq(patients.id, id), eq(patients.clinicId, clinicId)));
  return row;
}

export interface HistoryEntry {
  id: string;
  createdAt: Date;
  reviewDate: string | null;
  medicines: DraftMedicine[]; // ready to load into the editor for "Repeat"
  tests: DraftTest[];
  vitals: VitalValues | null; // taken at that visit
}

const numStr = (v: string | null) => (v === null || Number(v) === 0 ? "" : String(Number(v)));

export async function patientHistory(clinicId: string, patientId: string, limit = 10): Promise<HistoryEntry[]> {
  const rxs = await db
    .select()
    .from(prescriptions)
    .where(and(eq(prescriptions.clinicId, clinicId), eq(prescriptions.patientId, patientId)))
    .orderBy(desc(prescriptions.createdAt))
    .limit(limit);
  if (!rxs.length) return [];
  const ids = rxs.map((r) => r.id);

  const items = await db
    .select({ item: prescriptionItems, brandName: drugs.brandName, form: drugs.form })
    .from(prescriptionItems)
    .leftJoin(drugs, eq(drugs.id, prescriptionItems.drugId))
    .where(inArray(prescriptionItems.prescriptionId, ids))
    .orderBy(prescriptionItems.sortOrder);
  const tests = await db
    .select()
    .from(prescriptionTests)
    .where(inArray(prescriptionTests.prescriptionId, ids))
    .orderBy(prescriptionTests.sortOrder);
  const visitVitals = await vitalsForPrescriptions(clinicId, ids);

  return rxs.map((rx) => ({
    id: rx.id,
    createdAt: rx.createdAt,
    reviewDate: rx.reviewDate,
    medicines: items
      .filter((i) => i.item.prescriptionId === rx.id)
      .map(({ item, brandName, form }) => ({
        key: newKey(),
        heard: "",
        drugId: item.drugId,
        drugName: brandName ?? item.drugText,
        form: form ?? "",
        confidence: "exact" as const,
        candidates: [],
        morning: numStr(item.doseMorning),
        noon: numStr(item.doseNoon),
        night: numStr(item.doseNight),
        frequency: item.frequency ?? "",
        quantity: item.doseQuantity ?? "",
        durationDays: item.durationDays ? String(item.durationDays) : "",
        durationText: item.durationText ?? "",
        food: item.food ?? "",
      })),
    tests: tests
      .filter((t) => t.prescriptionId === rx.id)
      .map((t) => ({
        key: newKey(),
        heard: "",
        testId: t.testId,
        testName: t.testText,
        confidence: "exact" as const,
        candidates: [],
      })),
    vitals: visitVitals.get(rx.id) ?? null,
  }));
}
