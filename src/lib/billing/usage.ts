// Recording paid calls and reading them back as monthly totals, budgets and bills.
import "server-only";
import { and, asc, count as countRows, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { billingSettings, clinics, doctors, invoices, usageEvents } from "@/db/schema";
import type { Clinic } from "@/lib/current-clinic";
import { estimateMonth, monthOf, monthRange, priceUsage, type Rates, type Usage } from "./money";

export type Settings = typeof billingSettings.$inferSelect;

export async function getSettings(): Promise<Settings> {
  const [row] = await db.select().from(billingSettings).where(eq(billingSettings.id, 1));
  if (row) return row;
  const [made] = await db.insert(billingSettings).values({ id: 1 }).onConflictDoNothing().returning();
  return made ?? (await db.select().from(billingSettings).where(eq(billingSettings.id, 1)))[0];
}

export const ratesOf = (s: Settings): Rates => ({
  usdInr: Number(s.usdInr),
  markupPct: Number(s.markupPct),
  voicePerMinUsd: Number(s.voicePerMinUsd),
  aiInPerMUsd: Number(s.aiInPerMUsd),
  aiCacheReadPerMUsd: Number(s.aiCacheReadPerMUsd),
  aiCacheWritePerMUsd: Number(s.aiCacheWritePerMUsd),
  aiOutPerMUsd: Number(s.aiOutPerMUsd),
});

/** Saves one paid call. Never throws: a billing hiccup must not stop a prescription. */
export async function recordUsage(clinicId: string, usage: Usage, model?: string) {
  try {
    const { costInr, chargeInr } = priceUsage(usage, ratesOf(await getSettings()));
    await db.insert(usageEvents).values({
      clinicId,
      service: usage.service,
      model: model ?? null,
      costInr: String(costInr),
      chargeInr: String(chargeInr),
      ...(usage.service === "voice"
        ? { seconds: usage.seconds.toFixed(2) }
        : { tokensIn: usage.tokensIn, tokensCacheRead: usage.tokensCacheRead, tokensCacheWrite: usage.tokensCacheWrite, tokensOut: usage.tokensOut }),
    });
  } catch (e) {
    console.warn(`Could not record ${usage.service} usage: ${e instanceof Error ? e.message : e}`);
  }
}

export interface MonthUsage {
  voiceSeconds: number;
  voiceRecordings: number;
  voiceCost: number;
  voiceCharge: number;
  aiReads: number;
  tokensIn: number;
  tokensCacheRead: number;
  tokensCacheWrite: number;
  tokensOut: number;
  aiCost: number;
  aiCharge: number;
}

const usageTotals = {
  voiceSeconds: sql<string>`coalesce(sum(${usageEvents.seconds}) filter (where ${usageEvents.service} = 'voice'), 0)`,
  voiceRecordings: sql<string>`count(*) filter (where ${usageEvents.service} = 'voice')`,
  voiceCost: sql<string>`coalesce(sum(${usageEvents.costInr}) filter (where ${usageEvents.service} = 'voice'), 0)`,
  voiceCharge: sql<string>`coalesce(sum(${usageEvents.chargeInr}) filter (where ${usageEvents.service} = 'voice'), 0)`,
  aiReads: sql<string>`count(*) filter (where ${usageEvents.service} = 'ai')`,
  tokensIn: sql<string>`coalesce(sum(${usageEvents.tokensIn}), 0)`,
  tokensCacheRead: sql<string>`coalesce(sum(${usageEvents.tokensCacheRead}), 0)`,
  tokensCacheWrite: sql<string>`coalesce(sum(${usageEvents.tokensCacheWrite}), 0)`,
  tokensOut: sql<string>`coalesce(sum(${usageEvents.tokensOut}), 0)`,
  aiCost: sql<string>`coalesce(sum(${usageEvents.costInr}) filter (where ${usageEvents.service} = 'ai'), 0)`,
  aiCharge: sql<string>`coalesce(sum(${usageEvents.chargeInr}) filter (where ${usageEvents.service} = 'ai'), 0)`,
};

const toNumbers = (row: Record<keyof MonthUsage, string>): MonthUsage =>
  Object.fromEntries(Object.entries(row).map(([k, v]) => [k, Number(v)])) as unknown as MonthUsage;

const inMonth = (month: string) => {
  const { start, end } = monthRange(month);
  return and(gte(usageEvents.createdAt, start), lt(usageEvents.createdAt, end));
};

export async function monthUsage(clinicId: string, month: string): Promise<MonthUsage> {
  const [row] = await db.select(usageTotals).from(usageEvents).where(and(eq(usageEvents.clinicId, clinicId), inMonth(month)));
  return toNumbers(row);
}

/** Every hospital's usage for the month (super admin), keyed by clinic id. */
export async function monthUsageByClinic(month: string): Promise<Map<string, MonthUsage>> {
  const rows = await db
    .select({ clinicId: usageEvents.clinicId, ...usageTotals })
    .from(usageEvents)
    .where(inMonth(month))
    .groupBy(usageEvents.clinicId);
  return new Map(rows.map(({ clinicId, ...r }) => [clinicId, toNumbers(r)]));
}

/** Voice minutes per day of the month (index 0 = the 1st). */
export async function dailyMinutes(clinicId: string, month: string, days: number): Promise<number[]> {
  const day = sql<number>`extract(day from ${usageEvents.createdAt} at time zone 'Asia/Kolkata')::int`;
  const rows = await db
    .select({ day, seconds: sql<string>`sum(${usageEvents.seconds})` })
    .from(usageEvents)
    .where(and(eq(usageEvents.clinicId, clinicId), eq(usageEvents.service, "voice"), inMonth(month)))
    .groupBy(day);
  const out = Array<number>(days).fill(0);
  for (const r of rows) out[Number(r.day) - 1] = Number(r.seconds) / 60;
  return out;
}

export async function doctorCount(clinicId: string): Promise<number> {
  const [row] = await db.select({ n: countRows() }).from(doctors).where(eq(doctors.clinicId, clinicId));
  return Number(row?.n ?? 0);
}

export interface Bill {
  usage: MonthUsage;
  doctors: number;
  feePerDoctor: number;
  fee: number;
  usageCharge: number;
  total: number;
  estimate: number; // whole-month total at this pace (same as total for a closed month)
}

export function billFrom(usage: MonthUsage, doctorsN: number, feePerDoctor: number, month: string): Bill {
  const usageCharge = usage.voiceCharge + usage.aiCharge;
  const fee = doctorsN * feePerDoctor;
  return { usage, doctors: doctorsN, feePerDoctor, fee, usageCharge, total: usageCharge + fee, estimate: estimateMonth(usageCharge, month) + fee };
}

export async function clinicBill(clinic: Clinic, month: string): Promise<Bill> {
  const [usage, n] = await Promise.all([monthUsage(clinic.id, month), doctorCount(clinic.id)]);
  return billFrom(usage, n, clinic.serviceFeeInr, month);
}

/**
 * What the hospital may use right now. The token plan has no voice or AI; a used-up budget pauses
 * the AI (or voice too), as the hospital admin chose. The fixed fee counts towards the budget.
 */
export async function usageGate(clinic: Clinic): Promise<{ voice: boolean; ai: boolean; reason?: string }> {
  if (clinic.plan === "token") return { voice: false, ai: false, reason: "Voice prescriptions are not part of this hospital's plan." };
  if (!clinic.budgetInr || clinic.budgetAction === "keep") return { voice: true, ai: true };
  const bill = await clinicBill(clinic, monthOf());
  if (bill.total < clinic.budgetInr) return { voice: true, ai: true };
  return clinic.budgetAction === "pause_all"
    ? { voice: false, ai: false, reason: "This month's budget is used up, so voice is paused. Type the prescription, or ask your admin to raise the budget." }
    : { voice: true, ai: false };
}

export async function invoiceFor(clinicId: string, month: string) {
  const [row] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.clinicId, clinicId), eq(invoices.month, `${month}-01`)));
  return row ?? null;
}

export async function allClinics() {
  return db.select().from(clinics).orderBy(asc(clinics.name));
}
