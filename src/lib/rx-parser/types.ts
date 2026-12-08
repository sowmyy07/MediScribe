export type FoodTiming = "before_food" | "after_food" | "empty_stomach" | "with_food";

/** Morning-noon-night counts. 0.5 = half tablet. */
export interface DosePattern {
  morning: number;
  noon: number;
  night: number;
}

export interface ParsedMedicine {
  drugText: string; // name as heard, e.g. "a to z ns"
  form?: string; // tab, cap, syrup, ...
  dose?: DosePattern;
  frequency?: string; // SOS, STAT, QID, WEEKLY
  quantity?: string; // "5 ml", "2 puffs"
  durationDays?: number;
  durationText?: string; // "continue"
  food?: FoodTiming;
  source: string; // the dictated words this row came from
}

export interface ParsedTest {
  testText: string; // e.g. "cbc", "usg abdomen"
  source: string;
}

/** A spoken instruction about the list itself rather than a new item. */
export type ParsedCommand =
  // "continue same tablets for another 2 weeks": copy the last prescription, optionally with a new duration
  | { kind: "repeat"; scope: "medicines" | "all"; durationDays?: number; durationText?: string; source: string }
  // "remove Dolo 650": take a row off the list
  | { kind: "remove"; text: string; source: string };

export interface ParsedPrescription {
  medicines: ParsedMedicine[];
  tests: ParsedTest[];
  commands: ParsedCommand[];
  reviewAfterDays?: number;
  warnings: string[];
}
