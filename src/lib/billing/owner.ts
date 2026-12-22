// The super admin area (/owner): who may enter, and the cross-hospital numbers only the owner sees.
// Entry is by the OWNER_KEY in .env, apart from hospital logins; without it set, the area does not exist (404).
import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { db } from "@/db/client";
import { clinics, invoices, platformCosts, providerChecks } from "@/db/schema";
import { monthOf, shiftMonth } from "./money";
import { billFrom, getSettings, monthUsageByClinic, type MonthUsage } from "./usage";

export const OWNER_COOKIE = "dv_owner";
const ownerKey = () => {
  const k = process.env.OWNER_KEY?.trim() ?? "";
  return k.length >= 16 ? k : null; // a short key is treated as not set
};
const token = (key: string) => createHash("sha256").update(`dhanvaani-owner:${key}`).digest("hex");

export const ownerAreaEnabled = () => ownerKey() !== null;

/** The cookie value for a correct key, or null. */
export function tokenForKey(key: string): string | null {
  const k = ownerKey();
  if (!k) return null;
  const a = createHash("sha256").update(key).digest();
  const b = createHash("sha256").update(k).digest();
  return timingSafeEqual(a, b) ? token(k) : null;
}

export async function isOwner(): Promise<boolean> {
  const k = ownerKey();
  const got = (await cookies()).get(OWNER_COOKIE)?.value;
  if (!k || !got) return false;
  const want = token(k);
  return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

/** Pages and actions of the owner area call this first. */
export async function requireOwner() {
  if (!(await isOwner())) notFound();
}

export interface ClinicRow {
  id: string;
  name: string;
  plan: "voice" | "token";
  serviceFeeInr: number;
  budgetInr: number | null;
  budgetAlertPct: number;
  doctors: number;
  usage: MonthUsage;
  billed: number; // usage charge + fee
  usageCharge: number;
  fee: number;
  cost: number; // what we pay the providers
  profit: number; // billed - cost (before platform costs)
}

const EMPTY: MonthUsage = { voiceSeconds: 0, voiceRecordings: 0, voiceCost: 0, voiceCharge: 0, aiReads: 0, tokensIn: 0, tokensCacheRead: 0, tokensCacheWrite: 0, tokensOut: 0, aiCost: 0, aiCharge: 0 };

export async function clinicRows(month: string): Promise<ClinicRow[]> {
  const [list, usage] = await Promise.all([
    db
      .select({ id: clinics.id, name: clinics.name, plan: clinics.plan, serviceFeeInr: clinics.serviceFeeInr, budgetInr: clinics.budgetInr, budgetAlertPct: clinics.budgetAlertPct, doctors: sql<number>`(select count(*)::int from "doctors" d where d."clinic_id" = "clinics"."id")` })
      .from(clinics)
      .orderBy(asc(clinics.name)),
    monthUsageByClinic(month),
  ]);
  return list.map((c) => {
    const u = usage.get(c.id) ?? EMPTY;
    const bill = billFrom(u, Number(c.doctors), c.serviceFeeInr, month);
    const cost = u.voiceCost + u.aiCost;
    return { ...c, doctors: Number(c.doctors), usage: u, billed: bill.total, usageCharge: bill.usageCharge, fee: bill.fee, cost, profit: bill.total - cost };
  });
}

export async function invoicesForMonth(month: string) {
  const rows = await db.select().from(invoices).where(eq(invoices.month, `${month}-01`));
  return new Map(rows.map((r) => [r.clinicId, r]));
}

/** Issued, unpaid invoices more than 7 days old. */
export async function overdueInvoices() {
  return db
    .select({ id: invoices.id, number: invoices.number, totalInr: invoices.totalInr, issuedAt: invoices.issuedAt, clinic: clinics.name })
    .from(invoices)
    .innerJoin(clinics, eq(clinics.id, invoices.clinicId))
    .where(and(isNull(invoices.paidAt), lt(invoices.issuedAt, new Date(Date.now() - 7 * 86_400_000))))
    .orderBy(asc(invoices.issuedAt));
}

export async function platformCostList() {
  return db.select().from(platformCosts).orderBy(asc(platformCosts.createdAt));
}

/** What the app recorded against what each provider's console says, for one month. */
export async function reconciliation(month: string) {
  const [rows, checks, settings] = await Promise.all([clinicRows(month), db.select().from(providerChecks).where(eq(providerChecks.month, `${month}-01`)), getSettings()]);
  const usdInr = Number(settings.usdInr);
  const sum = (f: (r: ClinicRow) => number) => rows.reduce((t, r) => t + f(r), 0);
  const app = {
    deepgram: { usd: sum((r) => r.usage.voiceCost) / usdInr, detail: `${(sum((r) => r.usage.voiceSeconds) / 60).toFixed(0)} min` },
    anthropic: { usd: sum((r) => r.usage.aiCost) / usdInr, detail: `${sum((r) => r.usage.aiReads)} reads` },
  };
  return (["deepgram", "anthropic"] as const).map((p) => {
    const consoleUsd = checks.find((c) => c.provider === p)?.consoleUsd;
    const diffPct = consoleUsd && Number(consoleUsd) > 0 ? ((app[p].usd - Number(consoleUsd)) / Number(consoleUsd)) * 100 : null;
    return { provider: p, appUsd: app[p].usd, detail: app[p].detail, consoleUsd: consoleUsd ? Number(consoleUsd) : null, diffPct };
  });
}

export const lastMonth = () => shiftMonth(monthOf(), -1);

