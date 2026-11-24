import { describe, expect, it } from "vitest";
import { caloriesFromWorkKj, formatEnergy } from "./energy.js";

describe("energy", () => {
  it("converts work to estimated calories in one place", () => {
    expect(Math.round(caloriesFromWorkKj(1000))).toBe(996);
  });
  it("formats kJ, estimated kcal or both, rounded", () => {
    expect(formatEnergy(500, "kj")).toEqual({ value: "500", unit: "kJ" });
    expect(formatEnergy(500, "kcal").unit).toContain("est.");
    expect(formatEnergy(500, "both").value).toBe("500 / 498");
  });
});
