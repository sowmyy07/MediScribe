import { describe, expect, it } from "vitest";
import { chargeRate, daysInMonth, estimateMonth, inr, isMonth, monthOf, monthRange, priceUsage, type Rates, shiftMonth } from "./money";

const rates: Rates = { usdInr: 88, markupPct: 10, voicePerMinUsd: 0.0098, aiInPerMUsd: 4, aiCacheReadPerMUsd: 0.2, aiCacheWritePerMUsd: 5, aiOutPerMUsd: 20 };

describe("priceUsage", () => {
  it("prices a minute of voice with the markup", () => {
    const p = priceUsage({ service: "voice", seconds: 60 }, rates);
    expect(p.costInr).toBeCloseTo(0.8624, 4);
    expect(p.chargeInr).toBeCloseTo(0.9486, 4);
  });

  it("prices each kind of AI token at its own rate", () => {
    const p = priceUsage({ service: "ai", tokensIn: 1_000_000, tokensCacheRead: 1_000_000, tokensCacheWrite: 1_000_000, tokensOut: 1_000_000 }, rates);
    expect(p.costInr).toBeCloseTo((4 + 0.2 + 5 + 20) * 88, 4);
    expect(p.chargeInr).toBeCloseTo(29.2 * 88 * 1.1, 2);
  });

  it("charges cost alone with no markup", () => {
    const p = priceUsage({ service: "voice", seconds: 90 }, { ...rates, markupPct: 0 });
    expect(p.chargeInr).toBe(p.costInr);
  });
});

describe("months", () => {
  it("uses Indian time for the month boundary", () => {
    expect(monthOf(new Date("2026-11-30T19:00:00Z"))).toBe("2026-12"); // 00:30 on 1 Dec in India
    expect(monthRange("2026-12").start.toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(monthRange("2026-12").end.toISOString()).toBe("2026-12-31T18:30:00.000Z");
  });

  it("moves across years and counts days", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(daysInMonth("2028-02")).toBe(29);
    expect(isMonth("2026-13")).toBe(false);
    expect(isMonth("2026-07")).toBe(true);
  });

  it("scales the running month to its end and leaves closed months alone", () => {
    const now = new Date("2026-12-10T06:00:00Z");
    expect(estimateMonth(1000, "2026-12", now)).toBeCloseTo(3100, 6);
    expect(estimateMonth(1000, "2026-11", now)).toBe(1000);
  });

  it("gives the hospital's rate per unit", () => {
    expect(chargeRate(0.0098, rates)).toBeCloseTo(0.9486, 4);
    expect(inr(4251.5)).toBe("₹4,251.50");
  });
});
