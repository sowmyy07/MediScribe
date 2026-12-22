// Staff invites and the people list. An admin (or the super admin, for a hospital's first admin)
// invites by email; the invite link lets the person set a name and password, which creates their login.
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { authSession, clinics, doctors, staff } from "@/db/schema";
import { auth } from "./auth";
import { sendEmail } from "./email";

export type StaffRow = typeof staff.$inferSelect;
export type Role = StaffRow["role"];
export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", doctor: "Doctor", front_desk: "Front desk" };
const INVITE_DAYS = 7;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const appUrl = () => (process.env.BETTER_AUTH_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");

/** "" = not a doctor, "new" = make a doctor row when they accept, or an existing doctor id. */
export type DoctorLink = "" | "new" | string;

export type InviteResult = { url: string; emailed: boolean } | { error: string };

/** Invites (or re-invites) someone to a hospital. Returns the link to share. */
export async function createInvite(input: {
  clinicId: string;
  email: string;
  role: Role;
  doctorLink: DoctorLink;
  invitedBy: string;
}): Promise<InviteResult> {
  const email = input.email.trim().toLowerCase();
  const link = input.role === "front_desk" ? "" : input.doctorLink;
  if (input.role === "doctor" && !link) return { error: "Pick the doctor record, or choose a new one." };

  const [live] = await db.select().from(staff).where(and(eq(staff.email, email), ne(staff.status, "removed"))).limit(1);
  if (live && live.clinicId !== input.clinicId) return { error: "This email already works at another hospital on Dhanvaani." };
  if (live?.status === "active") return { error: "This person already has access. Change their role instead." };

  let doctorId: string | null = null;
  if (link && link !== "new") {
    const [doc] = await db.select({ id: doctors.id }).from(doctors).where(and(eq(doctors.id, link), eq(doctors.clinicId, input.clinicId)));
    if (!doc) return { error: "That doctor record is not in this hospital." };
    const [taken] = await db
      .select({ id: staff.id })
      .from(staff)
      .where(and(eq(staff.doctorId, link), ne(staff.status, "removed"), live ? ne(staff.id, live.id) : undefined))
      .limit(1);
    if (taken) return { error: "That doctor record already belongs to someone else." };
    doctorId = link;
  }

  const token = randomBytes(32).toString("base64url");
  const values = {
    role: input.role,
    doctorId,
    linkNewDoctor: link === "new",
    inviteTokenHash: hashToken(token),
    inviteExpiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
    invitedBy: input.invitedBy,
  };
  if (live) await db.update(staff).set(values).where(eq(staff.id, live.id));
  else await db.insert(staff).values({ clinicId: input.clinicId, email, status: "invited", ...values });

  const [clinic] = await db.select({ name: clinics.name }).from(clinics).where(eq(clinics.id, input.clinicId));
  const url = `${appUrl()}/invite/${token}`;
  const emailed = await sendEmail(
    email,
    `You're invited to ${clinic?.name ?? "a hospital"} on Dhanvaani`,
    `${input.invitedBy} added you to ${clinic?.name} as ${ROLE_LABEL[input.role]}.\n\nSet up your account (the link works for ${INVITE_DAYS} days):\n${url}`,
  );
  return { url, emailed };
}

/** An invite that can still be accepted, with its hospital's name. */
export async function findInvite(token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const [row] = await db
    .select({ staff, clinicName: clinics.name, doctorName: doctors.name })
    .from(staff)
    .innerJoin(clinics, eq(clinics.id, staff.clinicId))
    .leftJoin(doctors, eq(doctors.id, staff.doctorId))
    .where(and(eq(staff.inviteTokenHash, hashToken(token)), eq(staff.status, "invited")))
    .limit(1);
  if (!row || !row.staff.inviteExpiresAt || row.staff.inviteExpiresAt < new Date()) return null;
  return row;
}

/** Creates (or reuses) the login for an invite and makes the staff row active. */
export async function acceptInvite(token: string, name: string, password: string): Promise<{ email: string } | { error: string }> {
  const invite = await findInvite(token);
  if (!invite) return { error: "This invite has expired or was already used. Ask your admin for a new one." };
  const row = invite.staff;
  const ctx = await auth.$context;
  const hash = await ctx.password.hash(password);

  // One person, one hospital: someone who left another hospital keeps their login and gets a new password.
  const existing = await ctx.internalAdapter.findUserByEmail(row.email);
  let userId: string;
  if (existing) {
    userId = existing.user.id;
    await ctx.internalAdapter.updateUser(userId, { name });
    if (await ctx.internalAdapter.findCredentialAccount(userId)) await ctx.internalAdapter.updatePassword(userId, hash);
    else await ctx.internalAdapter.linkAccount({ userId, providerId: "credential", accountId: userId, password: hash });
  } else {
    const user = await ctx.internalAdapter.createUser({ email: row.email, name, emailVerified: true }, { method: "invite" });
    userId = user.id;
    await ctx.internalAdapter.linkAccount({ userId, providerId: "credential", accountId: userId, password: hash });
  }

  const done = await db.transaction(async (tx) => {
    let doctorId = row.doctorId;
    if (!doctorId && row.linkNewDoctor) {
      const [doc] = await tx.insert(doctors).values({ clinicId: row.clinicId, name }).returning({ id: doctors.id });
      doctorId = doc.id;
    }
    return tx
      .update(staff)
      .set({ status: "active", userId, name, doctorId, linkNewDoctor: false, inviteTokenHash: null, inviteExpiresAt: null, lastSignInAt: new Date() })
      .where(and(eq(staff.id, row.id), eq(staff.status, "invited"), eq(staff.inviteTokenHash, hashToken(token))))
      .returning({ id: staff.id });
  });
  if (!done.length) return { error: "This invite was just used. Try signing in." };
  return { email: row.email };
}

/** Signs someone out on every device (removal, role change). */
export async function endSessions(userId: string | null) {
  if (userId) await db.delete(authSession).where(eq(authSession.userId, userId));
}

/** Everyone ever added to a hospital: people with access first, then invites, then removed. */
export async function staffList(clinicId: string) {
  const rows = await db
    .select({ staff, doctorName: doctors.name })
    .from(staff)
    .leftJoin(doctors, eq(doctors.id, staff.doctorId))
    .where(eq(staff.clinicId, clinicId))
    .orderBy(sql`case ${staff.status} when 'active' then 0 when 'invited' then 1 else 2 end`, asc(staff.createdAt));
  return rows.map((r) => ({ ...r.staff, doctorName: r.doctorName }));
}

/** Doctor rows in a hospital that nobody's login is linked to yet (for invites). */
export async function freeDoctors(clinicId: string) {
  const linked = db
    .select({ id: staff.doctorId })
    .from(staff)
    .where(and(eq(staff.clinicId, clinicId), ne(staff.status, "removed"), isNotNull(staff.doctorId)));
  return db
    .select({ id: doctors.id, name: doctors.name })
    .from(doctors)
    .where(and(eq(doctors.clinicId, clinicId), sql`${doctors.id} not in (${linked})`))
    .orderBy(asc(doctors.createdAt));
}

/** Active admins in a hospital (the last one can't be removed or demoted). */
export async function adminCount(clinicId: string) {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(staff)
    .where(and(eq(staff.clinicId, clinicId), eq(staff.role, "admin"), eq(staff.status, "active")));
  return r?.n ?? 0;
}
