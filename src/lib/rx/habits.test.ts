import { describe, expect, it } from "vitest";
import { compareDraft, type Expected } from "./compare";
import { emptyMedicine } from "./draft";
import { type UsualRow, usualFrom } from "./habits";

const row = (p: Partial<UsualRow>): UsualRow => ({
  drugId: "d1",
  morning: "",
  noon: "",
  night: "",
  frequency: "",
  durationDays: "",
  durationText: "",
  food: "",
  ...p,
});

describe("usual dose", () => {
  it("takes the most common dose, duration and food once seen twice", () => {
    const u = usualFrom([
      row({ morning: "1", night: "1", durationDays: "5", food: "after_food" }),
      row({ morning: "1", night: "1", durationDays: "5", food: "after_food" }),
      row({ frequency: "SOS", durationDays: "3" }),
    ]);
    expect(u.dose).toEqual({ morning: "1", noon: "", night: "1", frequency: "" });
    expect(u.days).toEqual({ durationDays: "5", durationText: "" });
    expect(u.food).toBe("after_food");
  });

  it("learns nothing from one prescription or a tie", () => {
    expect(usualFrom([row({ morning: "1" })]).dose).toBeUndefined();
    expect(usualFrom([row({ morning: "1" }), row({ morning: "1" }), row({ night: "1" }), row({ night: "1" })]).dose).toBeUndefined();
  });
});

describe("compare with the corrected result", () => {
  const want: Expected = {
    medicines: [{ drugId: "d1", name: "Dolo 650", morning: "1", noon: "", night: "1", frequency: "", durationDays: "5", durationText: "", food: "after_food" }],
    tests: [{ testId: "t1", name: "CBC" }],
    reviewAfterDays: "5",
  };

  it("passes when everything matches", () => {
    const got = {
      medicines: [{ ...emptyMedicine(), drugId: "d1", drugName: "Dolo 650", morning: "1", night: "1", durationDays: "5", food: "after_food" }],
      tests: [{ key: "k", heard: "cbc", testId: "t1", testName: "CBC", confidence: "exact" as const, candidates: [] }],
      reviewAfterDays: "5",
      warnings: [],
    };
    const r = compareDraft(got, want);
    expect(r.diffs).toEqual([]);
    expect(r.pass).toBe(true);
  });

  it("lists what differs", () => {
    const got = {
      medicines: [
        { ...emptyMedicine(), drugId: "d1", drugName: "Dolo 650", morning: "1", durationDays: "5", food: "after_food" },
        { ...emptyMedicine(), heard: "do" },
      ],
      tests: [],
      reviewAfterDays: "",
      warnings: [],
    };
    expect(compareDraft(got, want).diffs).toEqual([
      "Dolo 650: dose 1-0-0, should be 1-0-1",
      'Extra medicine "do"',
      "Missed test CBC",
      "Review after none, should be 5 days",
    ]);
  });
});
