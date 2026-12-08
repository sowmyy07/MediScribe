import { describe, expect, it } from "vitest";
import { bmi, bmiFlag, flagFor, vitalsSummary } from "./ranges";

describe("vitals flags", () => {
  it("flags fever, high BP, low oxygen and high sugar", () => {
    expect(flagFor("temperatureF", 101.2)).toBe("high");
    expect(flagFor("temperatureF", 98.6)).toBeNull();
    expect(flagFor("bpSystolic", 150)).toBe("high");
    expect(flagFor("bpDiastolic", 80)).toBeNull();
    expect(flagFor("spo2", 92)).toBe("low");
    expect(flagFor("sugarMgDl", 240)).toBe("high");
    expect(flagFor("pulse", 52)).toBe("low");
  });

  it("does not flag a child's pulse or breathing by adult ranges", () => {
    expect(flagFor("pulse", 110, 5)).toBeNull();
    expect(flagFor("respRate", 28, 5)).toBeNull();
    expect(flagFor("temperatureF", 101, 5)).toBe("high");
  });

  it("works out BMI", () => {
    expect(bmi(170, 70)).toBe(24.2);
    expect(bmi(undefined, 70)).toBeNull();
    expect(bmiFlag(27.1)).toBe("high");
    expect(bmiFlag(27.1, 10)).toBeNull();
  });
});

describe("vitals summary", () => {
  it("reads like a prescription line", () => {
    const s = vitalsSummary({ bpSystolic: 150, bpDiastolic: 90, pulse: 78, temperatureF: 98.6, spo2: 98, weightKg: 70, heightCm: 170 });
    expect(s.map((x) => `${x.label} ${x.value}`)).toEqual(["BP 150/90 mmHg", "Pulse 78 /min", "Temp 98.6°F", "SpO₂ 98%", "Wt 70 kg", "Ht 170 cm", "BMI 24.2"]);
    expect(s[0].flag).toBe("high");
  });
});
