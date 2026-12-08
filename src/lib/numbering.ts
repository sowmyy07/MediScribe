// Hands out patient IDs and daily token numbers. A per-hospital lock inside the transaction means two
// people saving at the same moment never get the same number (the unique indexes are a second guard).
import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { db } from "@/db/client";
import { patients, vitals } from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Today's date (YYYY-MM-DD) in the hospital's time zone. */
export const todayIn = (timeZone: string) => new Date().toLocaleDateString("en-CA", { timeZone });

export async function nextPatientNo(tx: Tx, clinicId: string): Promise<number> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`patient_no:${clinicId}`}))`);
  const [row] = await tx
    .select({ max: sql<number>`coalesce(max(${patients.patientNo}), 0)::int` })
    .from(patients)
    .where(eq(patients.clinicId, clinicId));
  return row.max + 1;
}

export async function nextToken(tx: Tx, clinicId: string, visitDate: string): Promise<number> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`token:${clinicId}:${visitDate}`}))`);
  const [row] = await tx
    .select({ max: sql<number>`coalesce(max(${vitals.tokenNo}), 0)::int` })
    .from(vitals)
    .where(and(eq(vitals.clinicId, clinicId), eq(vitals.visitDate, visitDate)));
  return row.max + 1;
}
