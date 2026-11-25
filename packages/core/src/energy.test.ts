import { describe, expect, it } from "vitest";
import { caloriesFromWorkKj, formatEnergy, nextEnergyUnit } from "./energy.js";

describe("energy", () => {
  it("calories are within 1% of intervals.icu for 815 kJ and 885 kcal", () => {
    expect(Math.abs(caloriesFromWorkKj(815) - 885) / 885).toBeLessThan(0.01);
  });
  it("cycles kJ, kcal, both and back to kJ", () => {
    expect(nextEnergyUnit("kj")).toBe("kcal");
    expect(nextEnergyUnit("kcal")).toBe("both");
    expect(nextEnergyUnit("both")).toBe("kj");
  });
  it("converts work to estimated calories in one place", () => {
    expect(Math.round(caloriesFromWorkKj(1000))).toBe(1086);
  });
  it("formats kJ, estimated kcal or both, rounded", () => {
    expect(formatEnergy(500, "kj")).toEqual({ value: "500", unit: "kJ" });
    expect(formatEnergy(500, "kcal").unit).toContain("est.");
    expect(formatEnergy(500, "both").value).toBe("500 / 543");
  });
});
