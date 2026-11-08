// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { ZONES } from "@turbo/core";
import { describe, expect, it } from "vitest";
import {
  arcFraction,
  contrastRatio,
  onZoneColour,
  targetAngle,
} from "./dial.js";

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

  it("places the target on the same scale as the arc, following Ramps", () => {
    expect(targetAngle(0, 100)).toBe(135);
    expect(targetAngle(65, 100)).toBeCloseTo(270);
    expect(targetAngle(130, 100)).toBeCloseTo(405);
    expect(targetAngle(300, 100)).toBeCloseTo(405);
    expect(targetAngle(90, 200)).toBeLessThan(targetAngle(100, 200)!);
  });

  it("shows no target without a Workout or FTP", () => {
    expect(targetAngle(null, 200)).toBeNull();
    expect(targetAngle(150, 0)).toBeNull();
  });

  it("keeps the Zone pill text readable on every Zone colour", () => {
    for (const zone of ZONES)
      expect(
        contrastRatio(zone.colour, onZoneColour(zone.colour)),
      ).toBeGreaterThanOrEqual(4.5);
  });
});
