import { describe, expect, it } from "vitest";
import { applyFixes, wordFixes } from "./fixes";

describe("applyFixes", () => {
  const fixes = [
    { heard: "bede", means: "BD" },
    { heard: "dollar", means: "Dolo" },
    { heard: "pan d", means: "Pan-D" },
  ];
  it("replaces whole words in any case", () => {
    expect(applyFixes("Dollar 650 Bede after food", fixes)).toBe("Dolo 650 BD after food");
  });
  it("leaves parts of other words alone", () => {
    expect(applyFixes("dollars bedecked", fixes)).toBe("dollars bedecked");
  });
  it("matches several words with any spacing", () => {
    expect(applyFixes("pan  D 40 morning", fixes)).toBe("Pan-D 40 morning");
  });
  it("is safe to run twice", () => {
    const once = applyFixes("dollar 650 bede", fixes);
    expect(applyFixes(once, fixes)).toBe(once);
  });
});

describe("wordFixes", () => {
  it("learns a misheard word", () => {
    expect(wordFixes("Dollar 650 1-0-1 after food", "Dolo 650 1-0-1 after food")).toEqual([{ heard: "dollar", means: "Dolo" }]);
  });
  it("learns a misheard dose word", () => {
    expect(wordFixes("augmentin 625 bede for 5 days", "augmentin 625 BD for 5 days")).toEqual([{ heard: "bede", means: "BD" }]);
  });
  it("ignores the doctor changing the dose, days or food timing", () => {
    expect(wordFixes("dolo 650 1-0-1 after food for 5 days", "dolo 650 1-0-1 before food for 7 days")).toEqual([]);
  });
  it("ignores added or removed words", () => {
    expect(wordFixes("dolo 650 for 5 days", "dolo 650 for 5 days. CBC test")).toEqual([]);
  });
  it("ignores a rewrite", () => {
    expect(wordFixes("a b c d e f g h", "p b q d r f s h t")).toEqual([]);
  });
  it("never learns a fix that keeps growing", () => {
    expect(wordFixes("dolo for 5 days", "dolo 650 for 5 days")).toEqual([]);
  });
  it("ignores punctuation-only changes", () => {
    expect(wordFixes("dolo 650, bd", "dolo 650 bd")).toEqual([]);
  });
});
