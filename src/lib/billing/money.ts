// Billing arithmetic with no database: rates -> cost and charge, months, estimates, rupee wording.
// Billing months run on Indian time, whatever the hospital's own time zone.

export const BILLING_TZ = "Asia/Kolkata";

export interface Rates {
  usdInr: number;
  markupPct: number;
  voicePerMinUsd: number;
  aiInPerMUsd: number;
  aiCacheReadPerMUsd: number;
  aiCacheWritePerMUsd: number;
  aiOutPerMUsd: number;
}

export type Usage =
  | { service: "voice"; seconds: number }
  | { service: "ai"; tokensIn: number; tokensCacheRead: number; tokensCacheWrite: number; tokensOut: number };

/** What one call costs us (provider price in rupees) and what the hospital pays (cost + markup). */
export function priceUsage(usage: Usage, r: Rates): { costInr: number; chargeInr: number } {
  const usd =
    usage.service === "voice"
      ? (usage.seconds / 60) * r.voicePerMinUsd
      : (usage.tokensIn * r.aiInPerMUsd + usage.tokensCacheRead * r.aiCacheReadPerMUsd + usage.tokensCacheWrite * r.aiCacheWritePerMUsd + usage.tokensOut * r.aiOutPerMUsd) / 1_000_000;
  const costInr = round4(usd * r.usdInr);
  return { costInr, chargeInr: round4(costInr * (1 + r.markupPct / 100)) };
}

/** The hospital's rate for one unit (a minute, or a million tokens), in rupees. */
export const chargeRate = (usdPerUnit: number, r: Rates) => usdPerUnit * r.usdInr * (1 + r.markupPct / 100);

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** "2026-12" for the month a moment falls in, on Indian time. */
export function monthOf(at: Date = new Date()): string {
  return at.toLocaleDateString("en-CA", { timeZone: BILLING_TZ }).slice(0, 7);
}

export const isMonth = (m: unknown): m is string => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** The month as an instant range [start, end) on Indian time, for querying created_at. */
export function monthRange(month: string): { start: Date; end: Date } {
  return { start: new Date(`${month}-01T00:00:00+05:30`), end: new Date(`${shiftMonth(month, 1)}-01T00:00:00+05:30`) };
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export const monthLabel = (month: string) =>
  new Date(`${month}-15T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

/**
 * Usage so far scaled to the whole month (the fixed fee is added by the caller).
 * Closed months return the usage as it is.
 */
export function estimateMonth(usageSoFar: number, month: string, now: Date = new Date()): number {
  if (month !== monthOf(now)) return usageSoFar;
  const day = Number(now.toLocaleDateString("en-CA", { timeZone: BILLING_TZ }).slice(8, 10));
  return (usageSoFar / day) * daysInMonth(month);
}

const inrFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inrWhole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** ₹4,251.50 (or ₹4,252 with whole: true). */
export const inr = (n: number, whole = false) => (whole ? inrWhole : inrFmt).format(n);
export const count = (n: number) => Math.round(n).toLocaleString("en-IN");
