import { describe, expect, it } from "vitest";
import {
  heartRateHold,
  holdCeilingText,
  memoryRideFile,
  Ride,
  remoteStatus,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

function ride(text: string, thresholdHeartRate: number | undefined = 167) {
  const turbo = simulatedTurbo();
  const strap = simulatedHeartRateStrap(130);
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "Ceiling",
    text,
    ftp: 325,
    thresholdHeartRate,
    turbo,
    heartRateStrap: strap,
    clock: { now: () => now },
    file: memoryRideFile(),
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      result.ride.tick();
    }
  };
  run(1);
  return { ride: result.ride, strap, run };
}

const STEP = "Mix\n-60m 140bpm";

describe("the 120% of FTP ceiling with an FTP of 325 W", () => {
  it("with an FTP of 325 W, the hold raises power up to 390 W while heart rate stays below target, and no further", () => {
    const { ride: r, strap, run } = ride(STEP);
    strap.setHeartRate(100);
    run(3000);
    expect(r.target).toBe(390);
    expect(heartRateHold(r.state)?.limit).toBe("highest");
  });

  it("with an FTP of 325 W, a Threshold Heart Rate of 167 and a 140bpm Step moved up to 166 bpm, the hold raises power above 285 W while heart rate stays below target", () => {
    const { ride: r, strap, run } = ride(STEP);
    for (let i = 0; i < 26; i++) r.adjust(1);
    expect(heartRateHold(r.state)?.targetBpm).toBe(166);
    strap.setHeartRate(151);
    run(3000);
    expect(r.target).toBeGreaterThan(285);
  });

  it("at the ceiling the Ride screen shows Heart rate is below target at 120% of FTP (390 W) for an FTP of 325 W", () => {
    const { ride: r, strap, run } = ride(STEP);
    strap.setHeartRate(100);
    run(3000);
    const hold = heartRateHold(r.state);
    expect(holdCeilingText(hold?.ceilingWatts ?? 0)).toBe(
      "Heart rate is below target at 120% of FTP (390 W)",
    );
  });

  it("at the ceiling the Remote shows the same message as the Ride screen", () => {
    const { ride: r, strap, run } = ride(STEP);
    strap.setHeartRate(100);
    run(3000);
    const s = remoteStatus(r).ride;
    expect(s?.hold).toBe("limit");
    expect(holdCeilingText(s?.holdCeilingWatts ?? 0)).toBe(
      holdCeilingText(heartRateHold(r.state)?.ceilingWatts ?? 0),
    );
    expect(s?.holdCeilingWatts).toBe(390);
  });

  it("no message about a lowest power is shown at any power", () => {
    const { ride: r, strap, run } = ride(STEP);
    strap.setHeartRate(190);
    run(3000);
    expect(heartRateHold(r.state)?.limit).toBeNull();
    expect(remoteStatus(r).ride?.holdLimit).not.toBe("lowest");
  });

  it("a press of + or - still never changes the power set on the Turbo by itself", () => {
    const { ride: r, run } = ride(STEP);
    run(130);
    const before = r.target;
    r.adjust(1);
    r.adjust(1);
    r.adjust(-1);
    expect(r.target).toBe(before);
  });

  it("a new Rider with no Threshold Heart Rate is held at 390 W at the ceiling too", () => {
    const { ride: r, strap, run } = ride(STEP, undefined);
    strap.setHeartRate(100);
    run(3000);
    expect(r.target).toBe(390);
    expect(heartRateHold(r.state)?.ceilingWatts).toBe(390);
  });

  it("a returning Rider with a Threshold Heart Rate of 167 who moves the target from 140 to 166 bpm is raised past 285 W", () => {
    const { ride: r, strap, run } = ride(STEP, 167);
    for (let i = 0; i < 26; i++) r.adjust(1);
    strap.setHeartRate(151);
    run(3000);
    expect(r.target).toBeGreaterThan(285);
  });
});
