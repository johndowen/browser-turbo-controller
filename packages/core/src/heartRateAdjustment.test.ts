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

  it("stops at 15 bpm either way", () => {
    const { ride: r, run } = ride();
    run(130);
    const base = bpm(r);
    for (let i = 0; i < 15; i++) r.adjust(1);
    expect(r.adjust(1).ok).toBe(false);
    expect(bpm(r)).toBe(base + 15);
    for (let i = 0; i < 30; i++) r.adjust(-1);
    expect(bpm(r)).toBe(base - 15);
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
