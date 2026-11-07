import { ZONES } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { arcFraction, contrastRatio, onZoneColour } from "./dial.js";

describe("dial", () => {
  it("fills the arc up to 130 percent of FTP", () => {
    expect(arcFraction(130, 100)).toBeCloseTo(1);
    expect(arcFraction(65, 100)).toBeCloseTo(0.5);
    expect(arcFraction(300, 100)).toBe(1);
  });

  it("shows an empty arc for missing power, never a made-up value", () => {
    expect(arcFraction(null, 200)).toBe(0);
    expect(arcFraction(150, 0)).toBe(0);
  });

  it("keeps the Zone pill text readable on every Zone colour", () => {
    for (const zone of ZONES) expect(contrastRatio(zone.colour, onZoneColour(zone.colour))).toBeGreaterThanOrEqual(4.5);
  });
});
