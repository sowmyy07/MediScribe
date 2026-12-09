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

/**
 * Puts the patient in today's queue in ONE database round trip: returns their open visit, or adds one
 * with the next token. Two desks adding at the same moment can pick the same token; the unique index
 * rejects the second (it inserts nothing) and it simply tries again. Null if the patient is not found.
 */
export async function queueVisit(clinicId: string, patientId: string, tz: string): Promise<{ id: string; tokenNo: number; created: boolean } | null> {
  const day = todayIn(tz);
  for (let attempt = 0; attempt < 5; attempt++) {
    const { rows } = await db.execute<{ id: string; token_no: number; created: boolean; patient_ok: boolean }>(sql`
      with p as (select id from patients where id = ${patientId} and clinic_id = ${clinicId}),
      o as (
        select v.id, v.token_no from visits v join p on p.id = v.patient_id
        where v.clinic_id = ${clinicId} and v.visit_date = ${day} and v.status in ('waiting', 'with_doctor')
        order by v.token_no desc limit 1
      ),
      n as (
        insert into visits (clinic_id, patient_id, visit_date, token_no)
        select ${clinicId}::uuid, p.id, ${day}::date,
          coalesce((select max(token_no) from visits where clinic_id = ${clinicId} and visit_date = ${day}), 0) + 1
        from p where not exists (select 1 from o)
        on conflict do nothing
        returning id, token_no
      )
      select id, token_no, false as created, true as patient_ok from o
      union all select id, token_no, true, true from n
      union all select null, null, false, exists (select 1 from p) where not exists (select 1 from o)`);
    const hit = rows.find((r) => r.id);
    if (hit) return { id: hit.id, tokenNo: hit.token_no, created: hit.created };
    if (!rows.some((r) => r.patient_ok)) return null;
  }
  throw new Error("Could not give a token, please try again");
}

// For each target status, where a visit may move from: a finished visit is never reopened by mistake.
const MOVES_FROM: Record<VisitStatus, VisitStatus[]> = {
  waiting: ["with_doctor", "no_show"],
  with_doctor: ["waiting"],
  done: ["waiting", "with_doctor"],
  no_show: ["waiting", "with_doctor"],
};

/** Moves a visit (call in, back to queue, seen, no-show) and writes the audit row, in ONE round trip. */
export async function moveVisitTo(clinicId: string, doctorId: string, visitId: string, to: VisitStatus): Promise<{ patientId: string } | null> {
  const from = sql.join(
    MOVES_FROM[to].map((s) => sql`${s}`),
    sql`, `,
  );
  const { rows } = await db.execute<{ patient_id: string }>(sql`
    with old as (
      select id, status from visits
      where id = ${visitId} and clinic_id = ${clinicId} and status in (${from})
      for update
    ),
    upd as (
      update visits v set
        status = ${to},
        called_at = case when ${to}::text = 'with_doctor' then now() when ${to}::text = 'waiting' then null else v.called_at end,
        completed_at = case when ${to}::text in ('done', 'no_show') then now() else null end
      from old where v.id = old.id
      returning v.id, v.patient_id, old.status as from_status
    ),
    audit as (
      insert into audit_log (clinic_id, actor_doctor_id, entity, entity_id, action, changes)
      select ${clinicId}::uuid, ${doctorId}::uuid, 'visit', id, ${to}::text, jsonb_build_object('from', from_status) from upd
    )
    select patient_id from upd`);
  return rows[0] ? { patientId: rows[0].patient_id } : null;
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
  const [byStatus, [fresh]] = await Promise.all([
    db
      .select({ status: visits.status, n: count() })
      .from(visits)
      .where(and(eq(visits.clinicId, clinicId), eq(visits.visitDate, day)))
      .groupBy(visits.status),
    db
      .select({ n: count() })
      .from(patients)
      .where(and(eq(patients.clinicId, clinicId), sql`(${patients.createdAt} at time zone ${tz})::date = ${day}::date`)),
  ]);
  const n = (s: VisitStatus) => byStatus.find((r) => r.status === s)?.n ?? 0;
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
