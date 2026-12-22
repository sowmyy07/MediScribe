// What the AI reader returns for one dictation, and how it becomes the parser's result.
// Pure code (no server imports), so it can be unit-tested.
import { z } from "zod";
import type { FoodTiming, ParsedCommand, ParsedPrescription } from "@/lib/rx-parser/types";

// Kept flat and simple: structured outputs work best without unions or numeric limits.
export const aiPrescriptionSchema = z.object({
  medicines: z.array(
    z.object({
      name: z.string(), // the clinic list's exact name when it clearly matches, else as heard
      form: z.enum(["", "tab", "cap", "syrup", "inj", "iv", "oint", "cream", "gel", "drops", "inhaler", "sachet", "lotion"]),
      morning: z.number(),
      noon: z.number(),
      night: z.number(),
      frequency: z.enum(["", "SOS", "STAT", "QID", "WEEKLY"]),
      quantity: z.string(), // "5 ml", "2 puffs"
      durationDays: z.number().nullable(),
      ongoing: z.boolean(), // "to continue", "long term"
      food: z.enum(["", "before_food", "after_food", "empty_stomach", "with_food"]),
    }),
  ),
  tests: z.array(z.string()),
  reviewAfterDays: z.number().nullable(),
  repeatPrevious: z.enum(["no", "medicines", "all"]), // "continue same tablets", "repeat previous prescription"
  repeatDurationDays: z.number().nullable(),
  repeatOngoing: z.boolean(),
  remove: z.array(z.string()), // "remove Dolo 650", "... except Pan 40"
  notes: z.string(), // the doctor's notes on the patient's current condition
});

export type AiPrescription = z.infer<typeof aiPrescriptionSchema>;

// A dose slot: 0, a half, or a small whole number. Anything else is dropped rather than guessed.
const slot = (n: number) => (Number.isFinite(n) && n >= 0 && n <= 10 ? Math.round(n * 2) / 2 : 0);
const days = (n: number | null) => (n !== null && Number.isFinite(n) && Math.round(n) >= 1 && Math.round(n) <= 365 ? Math.round(n) : undefined);

/** The AI's answer in the same shape the rule-based parser produces, plus the notes. */
export function toParsed(out: AiPrescription): { parsed: ParsedPrescription; notes: string } {
  const warnings: string[] = [];
  const medicines = out.medicines
    .filter((m) => m.name.trim())
    .map((m) => {
      const dose = { morning: slot(m.morning), noon: slot(m.noon), night: slot(m.night) };
      const hasDose = dose.morning + dose.noon + dose.night > 0;
      const drugText = m.name.trim();
      if (!hasDose && !m.frequency) warnings.push(`No dose given for "${drugText}"`);
      return {
        drugText,
        form: m.form || undefined,
        dose: hasDose ? dose : undefined,
        frequency: m.frequency || undefined,
        quantity: m.quantity.trim() || undefined,
        durationDays: m.ongoing ? undefined : days(m.durationDays),
        durationText: m.ongoing ? "continue" : undefined,
        food: (m.food || undefined) as FoodTiming | undefined,
        source: drugText,
      };
    });

  const commands: ParsedCommand[] = [];
  if (out.repeatPrevious !== "no") {
    commands.push({
      kind: "repeat",
      scope: out.repeatPrevious,
      durationDays: out.repeatOngoing ? undefined : days(out.repeatDurationDays),
      durationText: out.repeatOngoing ? "continue" : undefined,
      source: "repeat",
    });
  }
  for (const name of out.remove) if (name.trim()) commands.push({ kind: "remove", text: name.trim(), source: name.trim() });

  return {
    parsed: {
      medicines,
      tests: out.tests.filter((t) => t.trim()).map((t) => ({ testText: t.trim(), source: t.trim() })),
      commands,
      reviewAfterDays: days(out.reviewAfterDays),
      warnings,
    },
    notes: out.notes.trim(),
  };
}
