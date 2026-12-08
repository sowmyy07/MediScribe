import { describe, expect, it } from "vitest";
import { applyDictation } from "./apply";
import { type Draft, type DraftAction, type DraftMedicine, type DraftTest, emptyMedicine } from "./draft";

const med = (id: string, name: string, extra: Partial<DraftMedicine> = {}): DraftMedicine => ({
  ...emptyMedicine(),
  drugId: id,
  drugName: name,
  confidence: "exact",
  morning: "1",
  durationDays: "5",
  ...extra,
});
const test = (id: string, name: string): DraftTest => ({ key: `t-${id}`, heard: "", testId: id, testName: name, confidence: "exact", candidates: [] });
const draft = (medicines: DraftMedicine[] = [], tests: DraftTest[] = [], actions: DraftAction[] = []): Draft => ({
  medicines,
  tests,
  reviewAfterDays: "",
  warnings: [],
  actions,
});
const remove = (heard: string, extra: Partial<Extract<DraftAction, { kind: "remove" }>> = {}): DraftAction => ({
  kind: "remove",
  heard,
  drugIds: [],
  testIds: [],
  ...extra,
});
const previous = { createdAt: "2026-12-01T10:00:00Z", medicines: [med("d1", "Dolo 650"), med("d2", "Pan 40")], tests: [test("t1", "CBC")] };
const names = (d: Draft) => d.medicines.map((m) => `${m.drugName}:${m.durationDays}`);

describe("continue same tablets", () => {
  it("copies the last prescription's medicines with the new duration", () => {
    const repeat: DraftAction = { kind: "repeat", scope: "medicines", durationDays: "14", durationText: "" };
    const { draft: d, notes } = applyDictation(draft(), draft([], [], [repeat]), previous);
    expect(names(d)).toEqual(["Dolo 650:14", "Pan 40:14"]);
    expect(d.tests).toEqual([]);
    expect(notes[0]).toMatch(/^Continued 2 medicines from .* for 14 days$/);
  });

  it("keeps old durations when none is said, and copies tests for the whole prescription", () => {
    const repeat: DraftAction = { kind: "repeat", scope: "all", durationDays: "", durationText: "" };
    const { draft: d } = applyDictation(draft(), draft([], [], [repeat]), previous);
    expect(names(d)).toEqual(["Dolo 650:5", "Pan 40:5"]);
    expect(d.tests.map((t) => t.testName)).toEqual(["CBC"]);
  });

  it("says so when there is no previous prescription", () => {
    const repeat: DraftAction = { kind: "repeat", scope: "medicines", durationDays: "14", durationText: "" };
    const { draft: d, notes } = applyDictation(draft(), draft([], [], [repeat]), undefined);
    expect(d.medicines).toEqual([]);
    expect(notes).toEqual(["There is no previous prescription to continue"]);
  });

  it("updates a copied medicine that is dictated again instead of adding it twice", () => {
    const repeat: DraftAction = { kind: "repeat", scope: "medicines", durationDays: "14", durationText: "" };
    const { draft: d } = applyDictation(draft(), draft([med("d1", "Dolo 650", { frequency: "SOS", morning: "" })], [], [repeat]), previous);
    expect(d.medicines.map((m) => `${m.drugName}:${m.frequency}`)).toEqual(["Dolo 650:SOS", "Pan 40:"]);
  });
});

describe("remove", () => {
  const list = draft([med("d1", "Dolo 650"), med("d2", "Pan 40"), med("d3", "Pan D")], [test("t1", "CBC")]);

  it("removes by name", () => {
    const { draft: d, notes } = applyDictation(list, draft([], [], [remove("dolo 650")]));
    expect(names(d)).toEqual(["Pan 40:5", "Pan D:5"]);
    expect(notes).toEqual(["Removed Dolo 650"]);
  });

  it("removes by the start of the name when only one fits", () => {
    const { draft: d } = applyDictation(list, draft([], [], [remove("dolo")]));
    expect(names(d)).toEqual(["Pan 40:5", "Pan D:5"]);
  });

  it("asks which one when several fit", () => {
    const { draft: d, notes } = applyDictation(list, draft([], [], [remove("pan")]));
    expect(d.medicines).toHaveLength(3);
    expect(notes[0]).toBe('Not removed: say which "pan" — Pan 40 or Pan D');
  });

  it("removes a misheard name the matcher is sure about, never one with another strength", () => {
    expect(names(applyDictation(list, draft([], [], [remove("dollo 650", { sureDrugId: "d1" })])).draft)).toEqual(["Pan 40:5", "Pan D:5"]);
    const wrongStrength = applyDictation(list, draft([], [], [remove("pan 41", { drugIds: ["d3"] })]));
    expect(wrongStrength.draft.medicines).toHaveLength(3);
  });

  it("removes tests too, and says when a name is not on the list", () => {
    expect(applyDictation(list, draft([], [], [remove("cbc")])).draft.tests).toEqual([]);
    expect(applyDictation(list, draft([], [], [remove("augmentin")])).notes).toEqual(['Not removed: "augmentin" is not on the list']);
  });

  it("removes from rows copied by a repeat in the same dictation", () => {
    const repeat: DraftAction = { kind: "repeat", scope: "medicines", durationDays: "14", durationText: "" };
    const { draft: d } = applyDictation(draft(), draft([], [], [repeat, remove("dolo 650")]), previous);
    expect(names(d)).toEqual(["Pan 40:14"]);
  });
});
