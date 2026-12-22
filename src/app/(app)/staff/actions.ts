"use server";
// Staff & access: invite, change role, remove / restore, and links to share when email is off.
import { and, eq, ne } from "drizzle-orm";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db/client";
import { doctors, staff } from "@/db/schema";
import { auth, takeResetLink } from "@/lib/auth/auth";
import { adminCount, createInvite, endSessions, type InviteResult } from "@/lib/auth/staff";
import { requireAdmin } from "@/lib/current-clinic";

export type LinkState = (InviteResult & { email?: string }) | undefined;

const roleSchema = z.enum(["admin", "doctor", "front_desk"]);
const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(200),
  role: roleSchema,
  doctorLink: z.union([z.literal(""), z.literal("new"), z.string().uuid()]).default(""),
});

/** One of this hospital's staff rows, or null. */
async function ownRow(clinicId: string, staffId: string) {
  if (!z.string().uuid().safeParse(staffId).success) return null;
  const [row] = await db.select().from(staff).where(and(eq(staff.id, staffId), eq(staff.clinicId, clinicId)));
  return row ?? null;
}

export async function inviteStaff(_prev: LinkState, form: FormData): Promise<LinkState> {
  const { clinic, me } = await requireAdmin();
  const parsed = inviteSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const res = await createInvite({ clinicId: clinic.id, ...parsed.data, invitedBy: me.name });
  revalidatePath("/staff");
  return { ...res, email: parsed.data.email };
}

export async function newInviteLink(staffId: string): Promise<LinkState> {
  const { clinic, me } = await requireAdmin();
  const row = await ownRow(clinic.id, staffId);
  if (!row || row.status !== "invited") return { error: "This invite was already accepted or removed." };
  const doctorLink = row.doctorId ?? (row.linkNewDoctor ? "new" : "");
  const res = await createInvite({ clinicId: clinic.id, email: row.email, role: row.role, doctorLink, invitedBy: me.name });
  revalidatePath("/staff");
  return { ...res, email: row.email };
}

export async function resetLink(staffId: string): Promise<LinkState> {
  const { clinic } = await requireAdmin();
  const row = await ownRow(clinic.id, staffId);
  if (!row || row.status !== "active") return { error: "Only people with access can reset a password." };
  await auth.api.requestPasswordReset({ body: { email: row.email, redirectTo: "/reset" }, headers: await headers() });
  const url = takeResetLink(row.email);
  if (!url) return { error: "Couldn't make a link. Try again." };
  return { url, emailed: false, email: row.email };
}

export async function changeRole(staffId: string, form: FormData) {
  const { clinic } = await requireAdmin();
  const row = await ownRow(clinic.id, staffId);
  const role = roleSchema.safeParse(form.get("role"));
  if (!row || row.status === "removed" || !role.success || role.data === row.role) return;
  if (row.role === "admin" && row.status === "active" && (await adminCount(clinic.id)) <= 1) return; // keep one admin
  let doctorId = role.data === "front_desk" ? null : row.doctorId;
  let linkNewDoctor = role.data === "front_desk" ? false : row.linkNewDoctor;
  // Becoming a doctor needs a doctor row (it prints on prescriptions); their name fills it for now.
  if (role.data === "doctor" && !doctorId) {
    if (row.status === "active") {
      const [doc] = await db.insert(doctors).values({ clinicId: clinic.id, name: row.name || row.email }).returning({ id: doctors.id });
      doctorId = doc.id;
    } else linkNewDoctor = true;
  }
  await db.update(staff).set({ role: role.data, doctorId, linkNewDoctor }).where(eq(staff.id, row.id));
  revalidatePath("/staff");
}

export async function removeStaff(staffId: string) {
  const { clinic } = await requireAdmin();
  const row = await ownRow(clinic.id, staffId);
  if (!row || row.status === "removed") return;
  if (row.role === "admin" && row.status === "active" && (await adminCount(clinic.id)) <= 1) return; // keep one admin
  await db.update(staff).set({ status: "removed", inviteTokenHash: null, inviteExpiresAt: null }).where(eq(staff.id, row.id));
  await endSessions(row.userId); // signed out everywhere, at once
  revalidatePath("/staff");
}

export async function restoreStaff(staffId: string) {
  const { clinic } = await requireAdmin();
  const row = await ownRow(clinic.id, staffId);
  if (!row || row.status !== "removed" || !row.userId) return;
  const [elsewhere] = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.email, row.email), ne(staff.status, "removed"))).limit(1);
  if (elsewhere) return; // they now work somewhere else (or were invited again)
  try {
    await db.update(staff).set({ status: "active" }).where(eq(staff.id, row.id));
  } catch {
    return; // their doctor record now belongs to someone else: invite them again instead
  }
  revalidatePath("/staff");
}
