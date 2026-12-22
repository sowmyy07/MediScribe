// Which hospital (tenant), signed-in person and doctor the request belongs to. Every screen and query
// goes through here, and every query filters by clinic_id, so the same app serves any number of
// hospitals. The hospital comes from the signed-in person's staff row (one person, one hospital).
import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { db } from "@/db/client";
import { clinics, doctors, staff } from "@/db/schema";
import { auth } from "@/lib/auth/auth";
import { liveBus } from "@/lib/live/bus";

export type Clinic = typeof clinics.$inferSelect;
export type Doctor = typeof doctors.$inferSelect;
export type Role = (typeof staff.$inferSelect)["role"];

/** The signed-in person. canPrescribe: has a doctor row (doctors and doctor-admins). */
export type Me = {
  userId: string;
  staffId: string;
  name: string;
  email: string;
  role: Role;
  isAdmin: boolean;
  canPrescribe: boolean;
};
type Context = { clinic: Clinic; doctor: Doctor; me: Me };

// Hospitals and doctors rarely change, so they are read once per hospital and remembered. Saving
// settings, or any change to these tables (via the live bus), forgets them.
const remembered = new Map<string, Promise<{ clinic: Clinic; doctors: Doctor[] }>>();
let watching = false;

export function forgetCurrentContext() {
  remembered.clear();
}

async function loadClinic(clinicId: string) {
  const rows = await db
    .select({ clinic: clinics, doctor: doctors })
    .from(clinics)
    .leftJoin(doctors, eq(doctors.clinicId, clinics.id))
    .where(eq(clinics.id, clinicId))
    .orderBy(asc(doctors.createdAt));
  if (!rows.length) throw new Error(`Hospital ${clinicId} is not in the database`);
  return { clinic: rows[0].clinic, doctors: rows.flatMap((r) => (r.doctor ? [r.doctor] : [])) };
}

function clinicData(clinicId: string) {
  if (!watching) {
    watching = true;
    liveBus.subscribe((e) => {
      if (e.table === "clinics" || e.table === "doctors") forgetCurrentContext();
    });
  }
  let hit = remembered.get(clinicId);
  if (!hit) {
    hit = loadClinic(clinicId);
    hit.catch(() => remembered.delete(clinicId)); // try again next time
    remembered.set(clinicId, hit);
  }
  return hit;
}

/** The session's active staff row, or null when nobody (or a removed person) is signed in. */
export const getSignedIn = cache(async () => {
  await connection();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const [row] = await db
    .select()
    .from(staff)
    .where(and(eq(staff.userId, session.user.id), eq(staff.status, "active")))
    .limit(1);
  return row ? { session, staff: row } : null;
});

/** The context, or null when nobody is signed in (API routes answer 401 instead of redirecting). */
export const findContext = cache(async (): Promise<Context | null> => {
  const signedIn = await getSignedIn();
  if (!signedIn) return null;
  const { session, staff: row } = signedIn;
  const { clinic, doctors: list } = await clinicData(row.clinicId);
  const own = row.doctorId ? list.find((d) => d.id === row.doctorId) : undefined;
  // Front desk and non-doctor admins see the hospital's first doctor on screens that need one.
  const doctor = own ?? list[0];
  if (!doctor) throw new Error("This hospital has no doctor yet. Run: npm run clinic:create");
  const me: Me = {
    userId: session.user.id,
    staffId: row.id,
    name: row.name || session.user.name,
    email: row.email,
    role: row.role,
    isAdmin: row.role === "admin",
    canPrescribe: Boolean(own),
  };
  return { clinic, doctor, me };
});

/** Any signed-in staff member; everyone else goes to the sign-in page. */
export async function getCurrentContext(): Promise<Context> {
  const ctx = await findContext();
  if (!ctx) redirect("/sign-in");
  return ctx;
}

/** For API routes: the context, or a 401 / 403 response to return. */
export async function apiContext(need: "any" | "prescribe" = "any"): Promise<Context | Response> {
  const ctx = await findContext();
  if (!ctx) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (need === "prescribe" && !ctx.me.canPrescribe) return Response.json({ error: "Only doctors can do this." }, { status: 403 });
  return ctx;
}

/** Admins only (staff, settings, the bill); others go back to the home page. */
export async function requireAdmin(): Promise<Context> {
  const ctx = await getCurrentContext();
  if (!ctx.me.isAdmin) redirect("/");
  return ctx;
}

/** Doctors only (writing prescriptions, dictation, training). */
export async function requirePrescriber(): Promise<Context> {
  const ctx = await getCurrentContext();
  if (!ctx.me.canPrescribe) redirect("/");
  return ctx;
}
