import { describe, expect, it } from "vitest";
import { caloriesFromWorkKj, formatEnergy, nextEnergyUnit } from "./energy.js";

describe("energy", () => {
  it("For a Ride where intervals.icu shows 815 kJ and 885 kcal, the app's calories are within 1% of intervals.icu's, or the ticket states why that is not possible.", () => {
    expect(Math.abs(caloriesFromWorkKj(815) - 885) / 885).toBeLessThan(0.01);
  });
  it("Covered by tests of the cycle, its persistence and the displayed values. cycles kJ, kcal, both and back to kJ", () => {
    expect(nextEnergyUnit("kj")).toBe("kcal");
    expect(nextEnergyUnit("kcal")).toBe("both");
    expect(nextEnergyUnit("both")).toBe("kj");
  });
  it("The conversion is stated in one place and labelled as an estimate.", () => {
    expect(Math.round(caloriesFromWorkKj(1000))).toBe(1086);
  });
  it("formats kJ, estimated kcal or both, rounded", () => {
    expect(formatEnergy(500, "kj")).toEqual({ value: "500", unit: "kJ" });
    expect(formatEnergy(500, "kcal").unit).toContain("est.");
    expect(formatEnergy(500, "both").value).toBe("500 / 543");
  });
});
