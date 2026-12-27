import { describe, expect, it } from "vitest";
import {
  heartRateZoneOfBpm,
  heartRateZoneSeconds,
  memoryRideFile,
  Ride,
  remoteStatus,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

function ride(text: string, bpm: number) {
  const turbo = simulatedTurbo();
  const hr = simulatedHeartRateStrap(bpm);
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "Hold",
    text,
    ftp: 200,
    thresholdHeartRate: 167,
    turbo,
    heartRateStrap: hr,
    clock: { now: () => now },
    file: memoryRideFile(),
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 2; i++) {
    now += 1000;
    result.ride.tick();
  }
  return result.ride;
}

describe("Heart-rate Zone of a reading", () => {
  it("with a Threshold Heart Rate of 167, 153 bpm is Zone 3", () => {
    expect(heartRateZoneOfBpm(153, 167)).toBe(3);
  });
  it("has no Zone without a Threshold Heart Rate", () => {
    expect(heartRateZoneOfBpm(153, null)).toBeNull();
  });
  it("puts 158 bpm at Zone 4 and 167 bpm at Zone 5", () => {
    expect(heartRateZoneOfBpm(158, 167)).toBe(4);
    expect(heartRateZoneOfBpm(167, 167)).toBe(5);
  });
});

describe("Remote readout Zone", () => {
  it("is the Heart-rate Zone of the current heart rate during a Heart-rate Step", () => {
    const r = ride("Base\n-20m Z2 HR", 153);
    expect(remoteStatus(r).ride?.readings.zone).toBe("Z3");
  });
  it("is the power Zone of the planned power during a power Step", () => {
    const r = ride("Base\n-20m 65%", 153);
    expect(remoteStatus(r).ride?.readings.zone).toBe("Z2");
  });
});

describe("2124 heart-rate zone seconds", () => {
  it("2124-S1 counts each non-null point in its zone and gives null without a threshold or heart rate", () => {
    const hr = [120, 150, 160, 170, 180, 190, null, 140];
    expect(heartRateZoneSeconds(hr, 180)).toEqual([2, 2, 0, 1, 2]);
    expect(heartRateZoneSeconds(hr, null)).toBeNull();
    expect(heartRateZoneSeconds(hr, 0)).toBeNull();
    expect(heartRateZoneSeconds([null, null], 180)).toBeNull();
  });
});
