// Vitals: units, the values a nurse may enter, and when a value is outside the usual adult range.
// Flags only draw the doctor's eye; they never block anything. Shared by browser, server and tests.

export type VitalKey = "heightCm" | "weightKg" | "temperatureF" | "pulse" | "bpSystolic" | "bpDiastolic" | "spo2" | "respRate" | "sugarMgDl";
export type Flag = "high" | "low" | null;

export interface VitalDef {
  key: VitalKey;
  label: string;
  unit: string;
  min: number; // smallest value accepted (a typo guard, not a clinical limit)
  max: number;
  decimals: boolean;
}

export const VITALS: Record<VitalKey, VitalDef> = {
  heightCm: { key: "heightCm", label: "Height", unit: "cm", min: 30, max: 250, decimals: true },
  weightKg: { key: "weightKg", label: "Weight", unit: "kg", min: 1, max: 300, decimals: true },
  temperatureF: { key: "temperatureF", label: "Temperature", unit: "°F", min: 90, max: 110, decimals: true },
  pulse: { key: "pulse", label: "Pulse", unit: "/min", min: 20, max: 250, decimals: false },
  bpSystolic: { key: "bpSystolic", label: "BP systolic", unit: "mmHg", min: 50, max: 260, decimals: false },
  bpDiastolic: { key: "bpDiastolic", label: "BP diastolic", unit: "mmHg", min: 30, max: 160, decimals: false },
  spo2: { key: "spo2", label: "SpO₂", unit: "%", min: 50, max: 100, decimals: false },
  respRate: { key: "respRate", label: "Resp. rate", unit: "/min", min: 5, max: 80, decimals: false },
  sugarMgDl: { key: "sugarMgDl", label: "Blood sugar (RBS)", unit: "mg/dL", min: 20, max: 800, decimals: false },
};

export type VitalValues = Partial<Record<VitalKey, number | null>>;

/** Usual adult ranges. Children (under 13) have different pulse, BP and breathing rates, so those are not flagged. */
export function flagFor(key: VitalKey, value: number | null | undefined, ageYears?: number | null): Flag {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  const child = ageYears !== null && ageYears !== undefined && ageYears < 13;
  switch (key) {
    case "temperatureF":
      return value >= 100.4 ? "high" : value < 95 ? "low" : null;
    case "pulse":
      return child ? null : value > 100 ? "high" : value < 60 ? "low" : null;
    case "bpSystolic":
      return child ? null : value >= 140 ? "high" : value < 90 ? "low" : null;
    case "bpDiastolic":
      return child ? null : value >= 90 ? "high" : value < 60 ? "low" : null;
    case "spo2":
      return value < 95 ? "low" : null;
    case "respRate":
      return child ? null : value > 20 ? "high" : value < 12 ? "low" : null;
    case "sugarMgDl":
      return value >= 200 ? "high" : value < 70 ? "low" : null;
    default:
      return null;
  }
}

/** Body mass index, one decimal; null without both height and weight. */
export function bmi(heightCm?: number | null, weightKg?: number | null): number | null {
  if (!heightCm || !weightKg) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

export function bmiFlag(value: number | null, ageYears?: number | null): Flag {
  if (value === null || (ageYears !== null && ageYears !== undefined && ageYears < 18)) return null;
  return value >= 25 ? "high" : value < 18.5 ? "low" : null;
}

const num = (v: number | null | undefined) => (v === null || v === undefined ? null : Number(v));

/** Readable pieces for screens and the print: "BP 120/80 mmHg", "Temp 98.6 °F", ... */
export interface VitalItem {
  label: string;
  value: string; // with unit: "120/80 mmHg"
  bare: string; // without unit: "120/80" (the print puts the unit in the label)
  unit: string;
  flag: Flag;
}

export function vitalsSummary(v: VitalValues, ageYears?: number | null): VitalItem[] {
  const out: VitalItem[] = [];
  const sys = num(v.bpSystolic);
  const dia = num(v.bpDiastolic);
  if (sys !== null || dia !== null) {
    const f = [flagFor("bpSystolic", sys, ageYears), flagFor("bpDiastolic", dia, ageYears)];
    const bare = `${sys ?? "–"}/${dia ?? "–"}`;
    out.push({ label: "BP", value: `${bare} mmHg`, bare, unit: "mmHg", flag: f.includes("high") ? "high" : f.includes("low") ? "low" : null });
  }
  const simple: [VitalKey, string][] = [
    ["pulse", "Pulse"],
    ["temperatureF", "Temp"],
    ["spo2", "SpO₂"],
    ["respRate", "RR"],
    ["sugarMgDl", "RBS"],
    ["weightKg", "Wt"],
    ["heightCm", "Ht"],
  ];
  for (const [key, label] of simple) {
    const value = num(v[key]);
    if (value === null) continue;
    const unit = VITALS[key].unit;
    out.push({ label, value: `${value}${unit === "%" || unit === "°F" ? "" : " "}${unit}`, bare: String(value), unit, flag: flagFor(key, value, ageYears) });
  }
  const b = bmi(num(v.heightCm), num(v.weightKg));
  if (b !== null) out.push({ label: "BMI", value: String(b), bare: String(b), unit: "", flag: bmiFlag(b, ageYears) });
  return out;
}
