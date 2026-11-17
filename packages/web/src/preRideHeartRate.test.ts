import { describe, expect, it } from "vitest";
import { heartRateWarnings } from "./preRideHeartRate.js";

const ZONE = "Base\n-20m Z2 HR";
const BPM = "Base\n-20m 140bpm";
const POWER = "Base\n-20m 60%";

describe("PreRide heart-rate warnings", () => {
  it("says Heart-rate Steps ride at their starting power when no strap is connected", () => {
    const w = heartRateWarnings(BPM, null, false);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/starting power/);
    expect(w[0]).toMatch(/strap/);
  });

  it("says how to set a missing Threshold Heart Rate for a zone Step", () => {
    const w = heartRateWarnings(ZONE, null, true);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatch(/Threshold Heart Rate/);
    expect(w[0]).toMatch(/Profile/);
    expect(w[0]).toMatch(/starting power/);
  });

  it("does not ask for a Threshold Heart Rate for a bpm Step", () => {
    expect(heartRateWarnings(BPM, null, true)).toEqual([]);
  });

  it("warns about nothing when the strap and threshold are there, or no Step is a Heart-rate Step", () => {
    expect(heartRateWarnings(ZONE, 170, true)).toEqual([]);
    expect(heartRateWarnings(POWER, null, false)).toEqual([]);
  });

  it("gives both warnings when both are missing", () => {
    expect(heartRateWarnings(ZONE, null, false)).toHaveLength(2);
  });
});
