import { describe, expect, it } from "vitest";
import { type AiPrescription, toParsed } from "./prescription-schema";

const base: AiPrescription = {
  medicines: [],
  tests: [],
  reviewAfterDays: null,
  repeatPrevious: "no",
  repeatDurationDays: null,
  repeatOngoing: false,
  remove: [],
  notes: "",
};
const med = (m: Partial<AiPrescription["medicines"][number]>): AiPrescription["medicines"][number] => ({
  name: "Dolo 650",
  form: "",
  morning: 0,
  noon: 0,
  night: 0,
  frequency: "",
  quantity: "",
  durationDays: null,
  ongoing: false,
  food: "",
  ...m,
});

describe("toParsed", () => {
  it("maps a full medicine row", () => {
    const { parsed } = toParsed({ ...base, medicines: [med({ name: "Glycomet GP 1", morning: 1, night: 1, durationDays: 30, food: "before_food", form: "tab" })] });
    expect(parsed.medicines[0]).toMatchObject({
      drugText: "Glycomet GP 1",
      form: "tab",
      dose: { morning: 1, noon: 0, night: 1 },
      durationDays: 30,
      food: "before_food",
    });
    expect(parsed.warnings).toEqual([]);
  });

  it("keeps halves, drops impossible doses and flags a missing dose", () => {
    const { parsed } = toParsed({ ...base, medicines: [med({ morning: 0.5, night: 0.5 }), med({ name: "Pan 40", morning: -1, noon: 99 })] });
    expect(parsed.medicines[0].dose).toEqual({ morning: 0.5, noon: 0, night: 0.5 });
    expect(parsed.medicines[1].dose).toBeUndefined();
    expect(parsed.warnings).toEqual(['No dose given for "Pan 40"']);
  });

  it("uses frequency and ongoing duration", () => {
    const { parsed } = toParsed({ ...base, medicines: [med({ frequency: "SOS" }), med({ name: "Thyronorm 50", morning: 1, ongoing: true, durationDays: 30 })] });
    expect(parsed.medicines[0]).toMatchObject({ frequency: "SOS", dose: undefined });
    expect(parsed.medicines[1]).toMatchObject({ durationDays: undefined, durationText: "continue" });
    expect(parsed.warnings).toEqual([]);
  });

  it("maps tests, review, repeat and remove commands and trims notes", () => {
    const { parsed, notes } = toParsed({
      ...base,
      tests: ["CBC", " ", "Lipid profile"],
      reviewAfterDays: 7,
      repeatPrevious: "all",
      repeatDurationDays: 14,
      remove: ["Dolo 650"],
      notes: "  C/o fever x 3 days\nImpression: viral fever  ",
    });
    expect(parsed.tests.map((t) => t.testText)).toEqual(["CBC", "Lipid profile"]);
    expect(parsed.reviewAfterDays).toBe(7);
    expect(parsed.commands).toEqual([
      { kind: "repeat", scope: "all", durationDays: 14, durationText: undefined, source: "repeat" },
      { kind: "remove", text: "Dolo 650", source: "Dolo 650" },
    ]);
    expect(notes).toBe("C/o fever x 3 days\nImpression: viral fever");
  });

  it("ignores out-of-range days", () => {
    const { parsed } = toParsed({ ...base, reviewAfterDays: 0, medicines: [med({ morning: 1, durationDays: 9999 })] });
    expect(parsed.reviewAfterDays).toBeUndefined();
    expect(parsed.medicines[0].durationDays).toBeUndefined();
  });
});
