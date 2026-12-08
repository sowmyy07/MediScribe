import { describe, expect, it } from "vitest";
import { parsePatientCode, patientCode, patientPrefix } from "./branding";

describe("patient ID", () => {
  it("formats with the hospital prefix", () => {
    expect(patientCode("SC", 42)).toBe("SC-0042");
    expect(patientPrefix({ name: "Sri Chakra Hospital", patientIdPrefix: null })).toBe("SH");
    expect(patientPrefix({ name: "Sri Chakra Hospital", patientIdPrefix: "sch" })).toBe("SCH");
  });

  it("reads an ID typed into search", () => {
    expect(parsePatientCode("SC-0042", "SC")).toBe(42);
    expect(parsePatientCode("sc 42", "SC")).toBe(42);
    expect(parsePatientCode("#42", "SC")).toBe(42);
    expect(parsePatientCode("42", "SC")).toBe(42);
    expect(parsePatientCode("9876543210", "SC")).toBeNull(); // a phone number
    expect(parsePatientCode("Ravi", "SC")).toBeNull();
  });
});
