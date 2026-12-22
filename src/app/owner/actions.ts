"use server";
// Super admin writes. Every action checks the owner cookie first.
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db/client";
import { billingSettings, clinics, invoices, platformCosts, providerChecks } from "@/db/schema";
import { forgetCurrentContext } from "@/lib/current-clinic";
import { isMonth, monthOf } from "@/lib/billing/money";
import { clinicRows, OWNER_COOKIE, requireOwner, tokenForKey } from "@/lib/billing/owner";
import { createInvite, type InviteResult } from "@/lib/auth/staff";

export async function enterOwner(_prev: { error?: string } | undefined, form: FormData) {
  const value = tokenForKey(String(form.get("key") ?? ""));
  if (!value) return { error: "That key is not right." };
  (await cookies()).set(OWNER_COOKIE, value, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/owner", maxAge: 60 * 60 * 24 * 30 });
  redirect("/owner");
}

export async function leaveOwner() {
  (await cookies()).delete({ name: OWNER_COOKIE, path: "/owner" });
  redirect("/");
}

const money = (max: number) => z.coerce.number().min(0).max(max);
const text = z
  .string()
  .trim()
  .max(300)
  .transform((v) => v || null);

const settingsSchema = z.object({
  usdInr: money(1000),
  markupPct: money(500),
  voicePerMinUsd: money(10),
  aiInPerMUsd: money(1000),
  aiCacheReadPerMUsd: money(1000),
  aiCacheWritePerMUsd: money(1000),
  aiOutPerMUsd: money(1000),
  sellerName: text,
  sellerAddress: text,
  sellerPhone: text,
  sellerEmail: text,
  sellerGstin: text,
  sellerUpi: text,
});

export async function saveBillingSettings(form: FormData) {
  await requireOwner();
  const d = settingsSchema.parse(Object.fromEntries(Object.keys(settingsSchema.shape).map((k) => [k, form.get(k) ?? ""])));
  await db
    .update(billingSettings)
    .set({
      usdInr: String(d.usdInr),
      markupPct: String(d.markupPct),
      voicePerMinUsd: String(d.voicePerMinUsd),
      aiInPerMUsd: String(d.aiInPerMUsd),
      aiCacheReadPerMUsd: String(d.aiCacheReadPerMUsd),
      aiCacheWritePerMUsd: String(d.aiCacheWritePerMUsd),
      aiOutPerMUsd: String(d.aiOutPerMUsd),
      sellerName: d.sellerName,
      sellerAddress: d.sellerAddress,
      sellerPhone: d.sellerPhone,
      sellerEmail: d.sellerEmail,
      sellerGstin: d.sellerGstin,
      sellerUpi: d.sellerUpi,
      updatedAt: new Date(),
    })
    .where(eq(billingSettings.id, 1));
  revalidatePath("/owner", "layout");
}

export async function addPlatformCost(form: FormData) {
  await requireOwner();
  const d = z.object({ name: z.string().trim().min(1).max(80), monthlyInr: money(10_000_000) }).parse({ name: form.get("name"), monthlyInr: form.get("monthlyInr") });
  await db.insert(platformCosts).values({ name: d.name, monthlyInr: String(d.monthlyInr) });
  revalidatePath("/owner", "layout");
}

export async function removePlatformCost(form: FormData) {
  await requireOwner();
  const id = z.uuid().parse(form.get("id"));
  await db.delete(platformCosts).where(eq(platformCosts.id, id));
  revalidatePath("/owner", "layout");
}

export async function saveProviderCheck(form: FormData) {
  await requireOwner();
  const d = z.object({ month: z.string().refine(isMonth), provider: z.enum(["deepgram", "anthropic"]), consoleUsd: money(1_000_000) }).parse({ month: form.get("month"), provider: form.get("provider"), consoleUsd: form.get("consoleUsd") });
  await db
    .insert(providerChecks)
    .values({ month: `${d.month}-01`, provider: d.provider, consoleUsd: String(d.consoleUsd) })
    .onConflictDoUpdate({ target: [providerChecks.month, providerChecks.provider], set: { consoleUsd: String(d.consoleUsd) } });
  revalidatePath("/owner", "layout");
}

export async function saveClinicPlan(form: FormData) {
  await requireOwner();
  const d = z.object({ id: z.uuid(), plan: z.enum(["voice", "token"]), serviceFeeInr: z.coerce.number().int().min(0).max(1_000_000) }).parse({ id: form.get("id"), plan: form.get("plan"), serviceFeeInr: form.get("serviceFeeInr") });
  await db.update(clinics).set({ plan: d.plan, serviceFeeInr: d.serviceFeeInr }).where(eq(clinics.id, d.id));
  forgetCurrentContext();
  revalidatePath("/owner", "layout");
}

/** Freezes a closed month's bill for every hospital that has none yet. */
export async function issueInvoices(form: FormData) {
  await requireOwner();
  const month = String(form.get("month"));
  if (!isMonth(month) || month >= monthOf()) throw new Error("Only a finished month can be invoiced");
  const rows = await clinicRows(month);
  await db.transaction(async (tx) => {
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(invoices).where(eq(invoices.month, `${month}-01`));
    let seq = Number(n);
    for (const r of rows) {
      if (r.billed <= 0) continue;
      const exists = await tx
        .select({ id: invoices.id })
        .from(invoices)
        .where(and(eq(invoices.clinicId, r.id), eq(invoices.month, `${month}-01`)));
      if (exists.length) continue;
      seq += 1;
      // Amounts are frozen in paise-exact rupees, so the lines always add up to the total.
      const voice = Math.round(r.usage.voiceCharge * 100) / 100;
      const ai = Math.round(r.usage.aiCharge * 100) / 100;
      await tx.insert(invoices).values({
        clinicId: r.id,
        month: `${month}-01`,
        number: `DV-${month}-${String(seq).padStart(3, "0")}`,
        voiceMinutes: (r.usage.voiceSeconds / 60).toFixed(2),
        voiceInr: voice.toFixed(2),
        aiReads: r.usage.aiReads,
        aiInr: ai.toFixed(2),
        doctors: r.doctors,
        feePerDoctorInr: r.serviceFeeInr,
        totalInr: (voice + ai + r.fee).toFixed(2),
      });
    }
  });
  revalidatePath("/owner", "layout");
  revalidatePath("/usage", "layout");
}

export async function setInvoicePaid(form: FormData) {
  await requireOwner();
  const d = z.object({ id: z.uuid(), paid: z.enum(["1", "0"]) }).parse({ id: form.get("id"), paid: form.get("paid") });
  await db
    .update(invoices)
    .set({ paidAt: d.paid === "1" ? new Date() : null })
    .where(eq(invoices.id, d.id));
  revalidatePath("/owner", "layout");
  revalidatePath("/usage", "layout");
}

/** A hospital's first (or another) admin: the super admin invites them; they invite everyone else. */
export async function inviteHospitalAdmin(clinicId: string, _prev: (InviteResult & { email?: string }) | undefined, form: FormData) {
  await requireOwner();
  const parsed = z
    .object({
      email: z.string().trim().toLowerCase().email("Enter a valid email").max(200),
      doctorLink: z.union([z.literal(""), z.literal("new"), z.string().uuid()]).default(""),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const [clinic] = await db.select({ id: clinics.id }).from(clinics).where(eq(clinics.id, clinicId));
  if (!clinic) return { error: "Hospital not found." };
  const res = await createInvite({ clinicId, email: parsed.data.email, role: "admin", doctorLink: parsed.data.doctorLink, invitedBy: "Dhanvaani" });
  revalidatePath("/owner");
  return { ...res, email: parsed.data.email };
}
