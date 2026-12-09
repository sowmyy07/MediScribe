// Which hospital (tenant) and doctor the request belongs to. Every screen and query goes through here,
// and every query filters by clinic_id, so the same app serves any number of hospitals.
// Today: one hospital per installation, chosen by CLINIC_ID in .env (or the only/first one in the
// database). With logins this reads the signed-in user's hospital instead; nothing else has to change.
import "server-only";
import { asc, eq } from "drizzle-orm";
import { connection } from "next/server";
import { cache } from "react";
import { db } from "@/db/client";
import { clinics, doctors } from "@/db/schema";
import { liveBus } from "@/lib/live/bus";

export type Clinic = typeof clinics.$inferSelect;
export type Doctor = typeof doctors.$inferSelect;
type Context = { clinic: Clinic; doctor: Doctor };

// The hospital and doctor rarely change, so they are read once and remembered (every click used to
// re-read them). Saving settings, or any change to these tables (via the live bus), forgets them.
let remembered: Promise<Context> | null = null;
let watching = false;

export function forgetCurrentContext() {
  remembered = null;
}

async function load(): Promise<Context> {
  const configured = process.env.CLINIC_ID?.trim();
  if (configured && !/^[0-9a-f-]{36}$/i.test(configured)) throw new Error(`CLINIC_ID in .env is not a valid id: ${configured}`);
  const [row] = await db
    .select({ clinic: clinics, doctor: doctors })
    .from(clinics)
    .leftJoin(doctors, eq(doctors.clinicId, clinics.id))
    .where(configured ? eq(clinics.id, configured) : undefined)
    .orderBy(asc(clinics.createdAt), asc(doctors.createdAt))
    .limit(1);
  if (!row) throw new Error(configured ? `CLINIC_ID ${configured} is not in the database` : "No clinic found. Run: npm run clinic:create -- \"Hospital name\"");
  if (!row.doctor) throw new Error("This hospital has no doctor yet. Run: npm run clinic:create");
  return { clinic: row.clinic, doctor: row.doctor };
}

export const getCurrentContext = cache(async (): Promise<Context> => {
  // Data per hospital is always read at request time (this used to follow from the database read).
  await connection();
  if (!watching) {
    watching = true;
    liveBus.subscribe((e) => {
      if (e.table === "clinics" || e.table === "doctors") forgetCurrentContext();
    });
  }
  remembered ??= load();
  try {
    return await remembered;
  } catch (err) {
    remembered = null; // try again next time
    throw err;
  }
});
