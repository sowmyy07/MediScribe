import { describe, expect, it } from "vitest";
import { parsePrescription } from "./parse";

const dose = (morning: number, noon: number, night: number) => ({ morning, noon, night });

describe("medicines", () => {
  it("reads the doctor's own example", () => {
    const r = parsePrescription("A-Z NS morning 1 night 1");
    expect(r.medicines).toHaveLength(1);
    expect(r.medicines[0]).toMatchObject({ drugText: "a-z ns", dose: dose(1, 0, 1) });
  });

  it("reads duration and food", () => {
    const [m] = parsePrescription("A to Z NS morning one night one for ten days after food").medicines;
    expect(m).toMatchObject({ drugText: "a to z ns", dose: dose(1, 0, 1), durationDays: 10, food: "after_food" });
  });

  it("keeps the strength in the name and does not read 650 as a dose", () => {
    const [m] = parsePrescription("Dolo 650 night 1").medicines;
    expect(m).toMatchObject({ drugText: "dolo 650", dose: dose(0, 0, 1) });
  });

  it("reads 1-0-1 and 'one zero one'", () => {
    expect(parsePrescription("Pan 40 1-0-0 before food").medicines[0]).toMatchObject({
      drugText: "pan 40",
      dose: dose(1, 0, 0),
      food: "before_food",
    });
    expect(parsePrescription("Augmentin 625 one zero one for 5 days").medicines[0]).toMatchObject({
      drugText: "augmentin 625",
      dose: dose(1, 0, 1),
      durationDays: 5,
    });
  });

  it("reads OD / BD / TDS / HS / SOS", () => {
    const r = parsePrescription("Tab Cetirizine 10 HS, Dolo 650 SOS, Metformin 500 BD, Amlodipine 5 OD, Zifi 200 TDS");
    expect(r.medicines.map((m) => [m.drugText, m.dose ?? m.frequency])).toEqual([
      ["cetirizine 10", dose(0, 0, 1)],
      ["dolo 650", "SOS"],
      ["metformin 500", dose(1, 0, 1)],
      ["amlodipine 5", dose(1, 0, 0)],
      ["zifi 200", dose(1, 1, 1)],
    ]);
    expect(r.medicines[0].form).toBe("tab");
  });

  it("reads half tablets and weeks", () => {
    const [m] = parsePrescription("Thyronorm 25 half tablet morning for 2 weeks empty stomach").medicines;
    expect(m).toMatchObject({ drugText: "thyronorm 25", dose: dose(0.5, 0, 0), durationDays: 14, food: "empty_stomach" });
  });

  it("reads syrup quantity", () => {
    const [m] = parsePrescription("Syrup Ascoril 5 ml three times a day for 5 days").medicines;
    expect(m).toMatchObject({ drugText: "ascoril", form: "syrup", quantity: "5 ml", dose: dose(1, 1, 1), durationDays: 5 });
  });

  it("joins a dose split by a comma back to its medicine", () => {
    const r = parsePrescription("A to Z NS morning 1, night 1, for 10 days");
    expect(r.medicines).toHaveLength(1);
    expect(r.medicines[0]).toMatchObject({ dose: dose(1, 0, 1), durationDays: 10 });
  });

  it("splits several medicines on 'next'", () => {
    const r = parsePrescription("Dolo 650 1-1-1 next Pan D 1-0-0 before food");
    expect(r.medicines.map((m) => m.drugText)).toEqual(["dolo 650", "pan d"]);
  });

  it("warns when a medicine has no dose", () => {
    const r = parsePrescription("Dolo 650");
    expect(r.warnings).toEqual(['No dose given for "dolo 650"']);
  });

  it("marks continue", () => {
    expect(parsePrescription("Telma 40 OD continue").medicines[0]).toMatchObject({ durationText: "continue" });
  });
});

describe("spoken numbers", () => {
  it("joins spoken strengths", () => {
    const r = parsePrescription(
      "Dolo six fifty SOS, Zifi two hundred BD, Augmentin six twenty five BD, Thyronorm twenty five morning",
    );
    expect(r.medicines.map((m) => m.drugText)).toEqual(["dolo 650", "zifi 200", "augmentin 625", "thyronorm 25"]);
  });

  it("reads spoken durations and never merges typed digits", () => {
    expect(parsePrescription("Telma forty morning for twenty one days").medicines[0]).toMatchObject({
      drugText: "telma 40",
      durationDays: 21,
    });
    expect(parsePrescription("Pan 40 1-0-0").medicines[0]).toMatchObject({ drugText: "pan 40", dose: dose(1, 0, 0) });
  });

  it("keeps a spoken 1 0 1 as a dose", () => {
    expect(parsePrescription("Dolo six fifty one zero one").medicines[0]).toMatchObject({
      drugText: "dolo 650",
      dose: dose(1, 0, 1),
    });
  });

  it("reads spelled-out S O S", () => {
    expect(parsePrescription("Dolo 650 S O S").medicines[0].frequency).toBe("SOS");
  });
});

describe("tests and review", () => {
  it("reads the full dictation", () => {
    const r = parsePrescription(
      "A to Z NS morning 1 night 1 for 10 days after food, Dolo 650 SOS, tests CBC, ESR, LFT, scan USG abdomen, review after 5 days",
    );
    expect(r.medicines.map((m) => m.drugText)).toEqual(["a to z ns", "dolo 650"]);
    expect(r.tests.map((t) => t.testText)).toEqual(["cbc", "esr", "lft", "scan usg abdomen"]);
    expect(r.reviewAfterDays).toBe(5);
    expect(r.medicines[0].durationDays).toBe(10); // review "5 days" not taken as a duration
    expect(r.warnings).toEqual([]);
  });

  it("splits tests on 'and'", () => {
    expect(parsePrescription("investigations CBC and urine routine").tests.map((t) => t.testText)).toEqual([
      "cbc",
      "urine routine",
    ]);
  });

  it("recognises a scan without the word tests", () => {
    expect(parsePrescription("Dolo 650 SOS. Chest x ray").tests.map((t) => t.testText)).toEqual(["chest x-ray"]);
  });

  it("reads follow up in weeks", () => {
    expect(parsePrescription("follow up in 2 weeks").reviewAfterDays).toBe(14);
  });
});

describe("strength vs dose digits", () => {
  it("splits strength and spoken dose", () => {
    expect(parsePrescription("Augmentin six twenty five one zero one").medicines[0]).toMatchObject({
      drugText: "augmentin 625",
      dose: dose(1, 0, 1),
    });
  });
});

describe("speech without punctuation", () => {
  it("splits medicines on dose phrases", () => {
    const r = parsePrescription("dolo 650 1-0-1 for 3 days pan 40 od before food and cetirizine 10 at night");
    expect(r.medicines.map((m) => [m.drugText, m.dose])).toEqual([
      ["dolo 650", dose(1, 0, 1)],
      ["pan 40", dose(1, 0, 0)],
      ["cetirizine 10", dose(0, 0, 1)],
    ]);
    expect(r.medicines[0].durationDays).toBe(3);
    expect(r.medicines[1].food).toBe("before_food");
  });

  it("keeps morning and night together for one medicine", () => {
    const r = parsePrescription("a to z ns morning one night one for ten days after food dolo six fifty sos");
    expect(r.medicines.map((m) => m.drugText)).toEqual(["a to z ns", "dolo 650"]);
    expect(r.medicines[0]).toMatchObject({ dose: dose(1, 0, 1), durationDays: 10, food: "after_food" });
    expect(r.medicines[1].frequency).toBe("SOS");
  });

  it("starts tests at the word tests", () => {
    const r = parsePrescription("dolo 650 sos tests cbc esr review after 5 days");
    expect(r.medicines.map((m) => m.drugText)).toEqual(["dolo 650"]);
    expect(r.tests.map((t) => t.testText)).toEqual(["cbc esr"]); // split into CBC + ESR by the catalogue matcher
    expect(r.reviewAfterDays).toBe(5);
  });
});

describe("tens + dose digits", () => {
  it("reads 'pan forty one zero zero' as Pan 40, 1-0-0", () => {
    expect(parsePrescription("pan forty one zero zero before food").medicines[0]).toMatchObject({
      drugText: "pan 40",
      dose: dose(1, 0, 0),
    });
  });
});

describe("commands", () => {
  const cmds = (t: string) =>
    parsePrescription(t).commands.map((c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== "source")));

  it("reads continue same tablets with a new duration", () => {
    expect(cmds("Continue same tablets for another two weeks.")).toEqual([{ kind: "repeat", scope: "medicines", durationDays: 14 }]);
    expect(cmds("same medicines for a month")).toEqual([{ kind: "repeat", scope: "medicines", durationDays: 30 }]);
    expect(cmds("continue the same")).toEqual([{ kind: "repeat", scope: "medicines" }]);
    expect(cmds("repeat the previous prescription")).toEqual([{ kind: "repeat", scope: "all" }]);
    expect(parsePrescription("continue same tablets for 2 weeks").medicines).toEqual([]);
  });

  it("reads remove, also several and inside a repeat", () => {
    expect(cmds("remove Dolo 650")).toEqual([{ kind: "remove", text: "dolo 650" }]);
    expect(cmds("Stop the tab Pan 40.")).toEqual([{ kind: "remove", text: "pan 40" }]);
    expect(cmds("delete dolo 650 and pan 40").map((c) => c.kind === "remove" && c.text)).toEqual(["dolo 650", "pan 40"]);
    expect(cmds("continue same tablets except dolo 650")).toEqual([
      { kind: "repeat", scope: "medicines" },
      { kind: "remove", text: "dolo 650" },
    ]);
  });

  it("splits commands said without punctuation", () => {
    const rx = parsePrescription("continue same tablets for 2 weeks and remove dolo 650 add pan 40 od");
    expect(rx.commands.map((c) => c.kind)).toEqual(["repeat", "remove"]);
    expect(rx.medicines.map((m) => m.drugText)).toEqual(["pan 40"]);
  });

  it("does not read eye drops as a remove", () => {
    expect(cmds("eye drop 2 times a day")).toEqual([]);
  });
});

describe("test requests in plain English", () => {
  const tests = (t: string) => parsePrescription(t).tests.map((x) => x.testText);

  it("drops do / get / test / done around test names", () => {
    expect(tests("Do CBC test")).toEqual(["cbc"]);
    expect(tests("Do CBC")).toEqual(["cbc"]);
    expect(tests("please get CBC and ESR done")).toEqual(["cbc", "esr"]);
    expect(tests("kindly do lft")).toEqual(["lft"]);
  });

  it("starts tests at do mid-sentence", () => {
    const rx = parsePrescription("dolo 650 1-0-1 for 5 days please do cbc");
    expect(rx.medicines.map((m) => m.drugText)).toEqual(["dolo 650"]);
    expect(rx.tests.map((t) => t.testText)).toEqual(["cbc"]);
  });
});

describe("follow-up", () => {
  it("reads follow-up with a dash and 'Fridays' misheard for five days", () => {
    const rx = parsePrescription("Do a CBC test and follow-up after Fridays.");
    expect(rx.tests.map((t) => t.testText)).toEqual(["cbc"]);
    expect(rx.reviewAfterDays).toBe(5);
  });

  it("keeps a review phrase it cannot read out of the tests", () => {
    const rx = parsePrescription("tests cbc and follow-up after some time");
    expect(rx.tests.map((t) => t.testText)).toEqual(["cbc"]);
    expect(rx.warnings[0]).toMatch(/review date/);
  });
});

it("keeps 'till review' as continue", () => {
  const rx = parsePrescription("dolo 650 1-0-1 till review");
  expect(rx.medicines[0].durationText).toBe("continue");
  expect(rx.warnings).toEqual([]);
});
