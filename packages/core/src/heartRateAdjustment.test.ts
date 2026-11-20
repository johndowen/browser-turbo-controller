import { describe, expect, it } from "vitest";
import {
  foldRideFile,
  heartRateHold,
  memoryRideFile,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

const FTP = 200;
const WORKOUT = "Mix\n-2m 50%\n-12m Z2 HR\n-2m 60%\n-12m Z2 HR";

function ride(text = WORKOUT) {
  const turbo = simulatedTurbo();
  const strap = simulatedHeartRateStrap(145);
  let now = 1_700_000_000_000;
  const file = memoryRideFile();
  const result = Ride.start({
    name: "Adjust",
    text,
    ftp: FTP,
    thresholdHeartRate: 170,
    turbo,
    heartRateStrap: strap,
    clock: { now: () => now },
    file,
  });
  if (!result.ok) throw new Error(result.message);
  const r = result.ride;
  turbo.setPedalling(true);
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      r.tick();
    }
  };
  run(1);
  return { ride: r, strap, file, run };
}

const bpm = (r: Ride) => heartRateHold(r.state)?.targetBpm ?? 0;

describe("Heart-rate Adjustment", () => {
  it("+ raises the target heart rate by 1 bpm and - lowers it by 1 bpm", () => {
    const { ride: r, run } = ride();
    run(130);
    const base = bpm(r);
    for (let i = 0; i < 5; i++) expect(r.adjust(1).ok).toBe(true);
    expect(bpm(r)).toBe(base + 5);
    r.adjust(-1);
    expect(bpm(r)).toBe(base + 4);
  });

  it("moves from 90 bpm up to 1 bpm below the Threshold Heart Rate", () => {
    const { ride: r, run } = ride();
    run(130);
    for (let i = 0; i < 60; i++) r.adjust(1);
    const refused = r.adjust(1);
    expect(refused.ok).toBe(false);
    expect(refused.ok === false && refused.message).toContain("169 bpm");
    expect(bpm(r)).toBe(169);
    for (let i = 0; i < 100; i++) r.adjust(-1);
    const floor = r.adjust(-1);
    expect(floor.ok === false && floor.message).toContain("90 bpm");
    expect(bpm(r)).toBe(90);
    expect(heartRateHold(r.state)).toMatchObject({
      floorBpm: 90,
      ceilingBpm: 169,
    });
  });

  it("goes up to 180 bpm with no Threshold Heart Rate", () => {
    const turbo = simulatedTurbo();
    let now = 1_700_000_000_000;
    const result = Ride.start({
      name: "NoThr",
      text: "Mix\n-12m 140bpm",
      ftp: FTP,
      turbo,
      heartRateStrap: simulatedHeartRateStrap(140),
      clock: { now: () => now },
      file: memoryRideFile(),
    });
    if (!result.ok) throw new Error(result.message);
    turbo.setPedalling(true);
    now += 1000;
    result.ride.tick();
    for (let i = 0; i < 60; i++) result.ride.adjust(1);
    expect(bpm(result.ride)).toBe(180);
  });

  it("lets a target move more than 15 bpm from the planned target", () => {
    const { ride: r, run } = ride();
    run(130);
    const base = bpm(r);
    for (let i = 0; i < 22; i++) r.adjust(1);
    expect(bpm(r)).toBe(base + 22);
  });

  it("moves the power limit with the target, without a press changing power", () => {
    const { ride: r, strap, run } = ride();
    run(130);
    const before = r.target;
    const limitBefore = heartRateHold(r.state)?.startingWatts ?? 0;
    for (let i = 0; i < 22; i++) r.adjust(1);
    expect(r.target).toBe(before);
    expect(heartRateHold(r.state)?.startingWatts).toBeGreaterThan(limitBefore);
    strap.setHeartRate(100);
    run(600);
    expect(r.target).toBeGreaterThan(before * 1.25);
  });

  it("keeps the moved target and its power limit when the Ride is Resumed", () => {
    const { ride: r, file, run } = ride();
    run(130);
    for (let i = 0; i < 22; i++) r.adjust(1);
    const folded = heartRateHold(foldRideFile(file.lines()));
    expect(folded?.targetBpm).toBe(bpm(r));
    expect(folded?.startingWatts).toBe(heartRateHold(r.state)?.startingWatts);
  });

  it("acts at the next check without restarting the 3-minute wait", () => {
    const { ride: r, strap, run } = ride();
    run(130 + 100);
    strap.setHeartRate(145);
    const before = r.target;
    for (let i = 0; i < 10; i++) r.adjust(-1);
    run(75);
    expect(r.target).toBeLessThan(before);
  });

  it("logs each Heart-rate Adjustment in the Ride File and folds back on Resume", () => {
    const { ride: r, file, run } = ride();
    run(130);
    r.adjust(1);
    r.adjust(1);
    const logged = file.lines().filter((l) => l.includes('"hr-adjust"'));
    expect(logged).toHaveLength(2);
    const folded = foldRideFile(file.lines());
    expect(heartRateHold(folded)?.adjustmentBpm).toBe(2);
  });

  it("the next Heart-rate Step starts at its own target with no adjustment carried over", () => {
    const { ride: r, run } = ride();
    run(130);
    const base = bpm(r);
    r.adjust(1);
    r.skip();
    r.skip();
    run(1);
    expect(heartRateHold(r.state)?.adjustmentBpm).toBe(0);
    expect(bpm(r)).toBe(base);
  });

  it("Intensity Adjustment is refused during a Heart-rate Step and never changes it", () => {
    const { ride: r, run } = ride();
    run(130);
    const power = r.target;
    const refused = r.adjustIntensity(1);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.message).toMatch(/Heart-rate Step/);
    expect(r.state.adjustment).toBe(0);
    expect(r.target).toBe(power);
  });

  it("an Intensity Adjustment made earlier still applies to later power Steps", () => {
    const { ride: r, run } = ride();
    r.adjust(10);
    r.adjust(1);
    expect(r.state.adjustment).toBe(1);
    r.skip();
    r.adjust(1);
    expect(heartRateHold(r.state)?.adjustmentBpm).toBe(1);
    expect(r.state.adjustment).toBe(1);
    r.skip();
    expect(r.state.adjustment).toBe(1);
    expect(r.target).toBe(Math.round(120 * 1.01));
    run(1);
  });
});
