// Today's queue. A visit is one patient's day: token, status (waiting -> with_doctor -> done, or no_show)
// and, optionally, vitals. Every read is limited to the current hospital and its "today".
import "server-only";
import { and, asc, count, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { patients, prescriptions, visits, vitals } from "@/db/schema";
import { nextToken, todayIn } from "@/lib/numbering";
import { toEntry, type VitalsEntry } from "@/lib/vitals/store";

export type VisitStatus = (typeof visits.$inferSelect)["status"];
export type Visit = typeof visits.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const OPEN: VisitStatus[] = ["waiting", "with_doctor"];

/** The patient's visit today that is still in the queue, if any. */
export async function openVisit(clinicId: string, patientId: string, tz: string, tx: Tx | typeof db = db): Promise<Visit | null> {
  const [v] = await tx
    .select()
    .from(visits)
    .where(and(eq(visits.clinicId, clinicId), eq(visits.patientId, patientId), eq(visits.visitDate, todayIn(tz)), inArray(visits.status, OPEN)))
    .orderBy(desc(visits.tokenNo))
    .limit(1);
  return v ?? null;
}

/** Today's latest visit of any status (to show the token even after the patient was seen). */
export async function latestVisitToday(clinicId: string, patientId: string, tz: string): Promise<Visit | null> {
  const [v] = await db
    .select()
    .from(visits)
    .where(and(eq(visits.clinicId, clinicId), eq(visits.patientId, patientId), eq(visits.visitDate, todayIn(tz))))
    .orderBy(desc(visits.tokenNo))
    .limit(1);
  return v ?? null;
}

/** Today's visit the doctor marked as seen before writing the prescription (so a later prescription joins it). */
export async function seenWithoutRx(tx: Tx, clinicId: string, patientId: string, tz: string): Promise<Visit | null> {
  const [v] = await tx
    .select()
    .from(visits)
    .where(
      and(
        eq(visits.clinicId, clinicId),
        eq(visits.patientId, patientId),
        eq(visits.visitDate, todayIn(tz)),
        eq(visits.status, "done"),
        sql`${visits.prescriptionId} is null`,
      ),
    )
    .orderBy(desc(visits.tokenNo))
    .limit(1);
  return v ?? null;
}

/** The open visit, or a new one with the next token. Call inside a transaction. */
export async function ensureVisit(tx: Tx, clinicId: string, patientId: string, tz: string): Promise<{ visit: Visit; created: boolean }> {
  const open = await openVisit(clinicId, patientId, tz, tx);
  if (open) return { visit: open, created: false };
  const visitDate = todayIn(tz);
  const tokenNo = await nextToken(tx, clinicId, visitDate);
  const [visit] = await tx.insert(visits).values({ clinicId, patientId, visitDate, tokenNo }).returning();
  return { visit, created: true };
}

export interface QueueEntry {
  visit: Visit;
  patient: { id: string; patientNo: number; name: string; ageYears: number | null; sex: string | null; phone: string | null };
  vitals: VitalsEntry | null;
}

/** Everyone in today's queue, in token order, with their vitals if taken. */
export async function queueToday(clinicId: string, tz: string): Promise<QueueEntry[]> {
  const rows = await db
    .select({
      visit: visits,
      patient: { id: patients.id, patientNo: patients.patientNo, name: patients.name, ageYears: patients.ageYears, sex: patients.sex, phone: patients.phone },
      vitals,
    })
    .from(visits)
    .innerJoin(patients, eq(patients.id, visits.patientId))
    .leftJoin(vitals, eq(vitals.visitId, visits.id))
    .where(and(eq(visits.clinicId, clinicId), eq(visits.visitDate, todayIn(tz))))
    .orderBy(asc(visits.tokenNo));
  return rows.map((r) => ({ visit: r.visit, patient: r.patient, vitals: r.vitals ? toEntry(r.vitals) : null }));
}

export interface TodayCounts {
  total: number; // everyone who came or booked today
  waiting: number;
  withDoctor: number;
  done: number;
  noShow: number;
  newPatients: number;
}

export async function todayCounts(clinicId: string, tz: string): Promise<TodayCounts> {
  const day = todayIn(tz);
  const byStatus = await db
    .select({ status: visits.status, n: count() })
    .from(visits)
    .where(and(eq(visits.clinicId, clinicId), eq(visits.visitDate, day)))
    .groupBy(visits.status);
  const n = (s: VisitStatus) => byStatus.find((r) => r.status === s)?.n ?? 0;
  const [fresh] = await db
    .select({ n: count() })
    .from(patients)
    .where(and(eq(patients.clinicId, clinicId), sql`(${patients.createdAt} at time zone ${tz})::date = ${day}::date`));
  return {
    total: byStatus.reduce((a, r) => a + r.n, 0),
    waiting: n("waiting"),
    withDoctor: n("with_doctor"),
    done: n("done"),
    noShow: n("no_show"),
    newPatients: fresh.n,
  };
}

export interface VisitHistory {
  previous: number; // confirmed visits before today's
  lastSeen: Date | null;
}

/** How many times the doctor has seen this patient before (not counting a prescription from today's visit). */
export async function visitHistory(clinicId: string, patientId: string, excludePrescriptionId?: string | null): Promise<VisitHistory> {
  const where = and(
    eq(prescriptions.clinicId, clinicId),
    eq(prescriptions.patientId, patientId),
    eq(prescriptions.status, "confirmed"),
    excludePrescriptionId ? ne(prescriptions.id, excludePrescriptionId) : undefined,
  );
  const [row] = await db
    .select({ n: count(), last: sql<Date | null>`max(${prescriptions.confirmedAt})` })
    .from(prescriptions)
    .where(where);
  return { previous: row.n, lastSeen: row.last ? new Date(row.last) : null };
}
