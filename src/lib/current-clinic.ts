// Which hospital (tenant) and doctor the request belongs to. Every screen and query goes through here,
// and every query filters by clinic_id, so the same app serves any number of hospitals.
// Today: one hospital per installation, chosen by CLINIC_ID in .env (or the only/first one in the
// database). With logins this reads the signed-in user's hospital instead; nothing else has to change.
import "server-only";
import { asc, eq } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db/client";
import { clinics, doctors } from "@/db/schema";

export type Clinic = typeof clinics.$inferSelect;
export type Doctor = typeof doctors.$inferSelect;

export const getCurrentContext = cache(async (): Promise<{ clinic: Clinic; doctor: Doctor }> => {
  const configured = process.env.CLINIC_ID?.trim();
  if (configured && !/^[0-9a-f-]{36}$/i.test(configured)) throw new Error(`CLINIC_ID in .env is not a valid id: ${configured}`);
  const [clinic] = configured
    ? await db.select().from(clinics).where(eq(clinics.id, configured))
    : await db.select().from(clinics).orderBy(asc(clinics.createdAt)).limit(1);
  if (!clinic) throw new Error(configured ? `CLINIC_ID ${configured} is not in the database` : "No clinic found. Run: npm run clinic:create -- \"Hospital name\"");
  const [doctor] = await db.select().from(doctors).where(eq(doctors.clinicId, clinic.id)).orderBy(asc(doctors.createdAt)).limit(1);
  if (!doctor) throw new Error("This hospital has no doctor yet. Run: npm run clinic:create");
  return { clinic, doctor };
});
