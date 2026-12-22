// The editable prescription shown on the confirm screen. Shared by server and browser.
// Inputs are strings so the doctor can edit them freely; they are validated on save.
import { z } from "zod";

export type Confidence = "exact" | "high" | "low" | "not_found";

export interface Option {
  id: string;
  name: string;
}

export interface DraftMedicine {
  key: string; // React list key
  heard: string; // what speech-to-text heard; used to learn corrections
  drugId: string | null;
  drugName: string;
  form: string;
  confidence: Confidence;
  candidates: Option[];
  morning: string;
  noon: string;
  night: string;
  frequency: string; // "", SOS, STAT, QID, WEEKLY
  quantity: string;
  durationDays: string;
  durationText: string;
  food: string; // "", before_food, after_food, empty_stomach, with_food
  usual?: string[]; // fields filled from the doctor's usual way of prescribing this drug ("dose", "days", "food")
}

export interface DraftTest {
  key: string;
  heard: string;
  testId: string | null;
  testName: string;
  confidence: Confidence;
  candidates: Option[];
}

/** A spoken command the confirm screen applies to its list (see apply.ts). */
export type DraftAction =
  | { kind: "repeat"; scope: "medicines" | "all"; durationDays: string; durationText: string }
  // drugIds/testIds: catalogue items the removed name may mean, best first; sure*: the one it certainly means
  | { kind: "remove"; heard: string; drugIds: string[]; testIds: string[]; sureDrugId?: string; sureTestId?: string };

export interface Draft {
  medicines: DraftMedicine[];
  tests: DraftTest[];
  reviewAfterDays: string;
  warnings: string[];
  actions?: DraftAction[];
  clinicalNotes?: string; // the doctor's notes on the patient's current condition (complaints, findings, advice)
  readBy?: "ai" | "rules"; // which reader filled this dictation
}

export const FREQUENCIES = ["SOS", "STAT", "QID", "WEEKLY"] as const;
export const FOODS = {
  before_food: "Before food",
  after_food: "After food",
  empty_stomach: "Empty stomach",
  with_food: "With food",
} as const;

const doseNum = z
  .string()
  .trim()
  .transform((v) => (v === "" ? 0 : Number(v)))
  .pipe(z.number().min(0).max(10));

const optionalInt = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : Number(v)))
  .pipe(z.number().int().min(1).max(365).nullable());

export const saveMedicineSchema = z
  .object({
    heard: z.string(),
    drugId: z.uuid({ message: "Pick a medicine from the list or add it as new" }),
    drugName: z.string().min(1),
    form: z.string(),
    morning: doseNum,
    noon: doseNum,
    night: doseNum,
    frequency: z.enum(["", ...FREQUENCIES]),
    quantity: z.string().trim().max(40),
    durationDays: optionalInt,
    durationText: z.string().trim().max(40),
    food: z.enum(["", "before_food", "after_food", "empty_stomach", "with_food"]),
  })
  .refine((m) => m.frequency !== "" || m.morning + m.noon + m.night > 0, {
    message: "Every medicine needs a dose (e.g. 1-0-1) or a frequency like SOS",
  });

export const saveTestSchema = z.object({
  heard: z.string(),
  testId: z.uuid({ message: "Pick a test from the list or add it as new" }),
  testName: z.string().min(1),
});

export const saveDraftSchema = z.object({
  // "example": a training example from the Training page, saved with no patient and never printed.
  mode: z.enum(["patient", "example"]).default("patient"),
  patientId: z.uuid().nullable(),
  transcript: z.string().max(10000),
  medicines: z.array(saveMedicineSchema).max(30),
  tests: z.array(saveTestSchema).max(30),
  reviewAfterDays: optionalInt,
  clinicalNotes: z.string().trim().max(2000).default(""),
});

let counter = 0;
export const newKey = () => `k${Date.now().toString(36)}${(counter++).toString(36)}`;

export function emptyMedicine(): DraftMedicine {
  return {
    key: newKey(),
    heard: "",
    drugId: null,
    drugName: "",
    form: "",
    confidence: "not_found",
    candidates: [],
    morning: "",
    noon: "",
    night: "",
    frequency: "",
    quantity: "",
    durationDays: "",
    durationText: "",
    food: "",
  };
}

/** "1-0-1", or the frequency (SOS ...) when there is no pattern. */
export function formatDose(m: { morning: string | number; noon: string | number; night: string | number; frequency?: string | null }) {
  const nums = [m.morning, m.noon, m.night].map((v) => (v === "" || v === null ? 0 : Number(v)));
  if (nums.some((v) => v > 0)) return nums.map((v) => (v === 0.5 ? "½" : String(v))).join("-");
  return m.frequency ?? "";
}
