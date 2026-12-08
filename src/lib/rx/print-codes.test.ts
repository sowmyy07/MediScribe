import { describe, expect, it } from "vitest";
import { doseText, splitType } from "./print-codes";

describe("print codes", () => {
  it("splits the form into its own column", () => {
    expect(splitType("tab A to Z NS")).toEqual({ type: "TAB", name: "A to Z NS" });
    expect(splitType("syrup Ascoril LS")).toEqual({ type: "SYP", name: "Ascoril LS" });
    expect(splitType("urimax", "cap")).toEqual({ type: "CAP", name: "urimax" });
    expect(splitType("urimax")).toEqual({ type: "", name: "urimax" });
  });

  it("prints the dose pattern or the frequency", () => {
    expect(doseText({ morning: "1.00", noon: "0.00", night: "1.00", frequency: null })).toBe("1 – 0 – 1");
    expect(doseText({ morning: "0.5", noon: null, night: "0.5", frequency: null })).toBe("½ – 0 – ½");
    expect(doseText({ morning: null, noon: null, night: null, frequency: "SOS" })).toBe("SOS");
  });
});
