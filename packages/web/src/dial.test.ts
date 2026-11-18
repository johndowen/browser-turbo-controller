// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { ZONES } from "@turbo/core";
import { describe, expect, it } from "vitest";
import {
  arcFraction,
  contrastRatio,
  heartRateScale,
  onZoneColour,
  targetAngle,
} from "./dial.js";

describe("dial heart-rate scale", () => {
  it("During a Heart-rate Step the dial runs from 40% to 110% of Threshold Heart Rate", () => {
    expect(heartRateScale(150, 140)).toEqual({ min: 60, max: 165 });
  });

  it("During a Heart-rate Step with no Threshold Heart Rate the dial runs from 40 bpm below to 40 bpm above the target heart rate", () => {
    expect(heartRateScale(null, 140)).toEqual({ min: 100, max: 180 });
    expect(targetAngle(140, heartRateScale(null, 140))).toBeCloseTo(270);
  });

  it("puts the target near the middle of the arc, unlike the power scale", () => {
    const heartRateAngle = targetAngle(140, heartRateScale(180, 140)) ?? 0;
    const powerAngle = targetAngle(140) ?? 0;
    expect(Math.abs(heartRateAngle - 270)).toBeLessThan(
      Math.abs(powerAngle - 270),
    );
  });
});

describe("dial", () => {
  it("fills the arc from 0 to 350 W whatever the FTP", () => {
    expect(arcFraction(350)).toBeCloseTo(1);
    expect(arcFraction(175)).toBeCloseTo(0.5);
    expect(arcFraction(0)).toBe(0);
  });

  it("never draws past the end of the dial for a very high power", () => {
    expect(arcFraction(900)).toBe(1);
    expect(arcFraction(-20)).toBe(0);
  });

  it("shows an empty arc for missing power, never a made-up value", () => {
    expect(arcFraction(null)).toBe(0);
  });

  it("places the target on the same scale as the arc, following Ramps", () => {
    expect(targetAngle(0)).toBe(135);
    expect(targetAngle(175)).toBeCloseTo(270);
    expect(targetAngle(350)).toBeCloseTo(405);
    expect(targetAngle(900)).toBeCloseTo(405);
    expect(targetAngle(90) ?? 0).toBeLessThan(targetAngle(100) ?? 0);
  });

  it("shows no target without a Workout", () => {
    expect(targetAngle(null)).toBeNull();
  });

  it("keeps the Zone pill text readable on every Zone colour", () => {
    for (const zone of ZONES)
      expect(
        contrastRatio(zone.colour, onZoneColour(zone.colour)),
      ).toBeGreaterThanOrEqual(4.5);
  });
});
