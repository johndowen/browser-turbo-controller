// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { describe, expect, it } from "vitest";
import {
  calculate,
  foldRideFile,
  liveStats,
  memoryRideFile,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

const FTP = 200;
// 2 minutes at 100 W, 1 minute at 200 W.
const WORKOUT = `-2m 50%\n-1m 100%`;

function ride() {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const file = memoryRideFile();
  const result = Ride.start({
    name: "W",
    text: WORKOUT,
    ftp: FTP,
    turbo,
    heartRateStrap: simulatedHeartRateStrap(130),
    clock: { now: () => now },
    file,
  });
  if (!result.ok) throw new Error(result.message);
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      result.ride.tick();
    }
  };
  turbo.setPedalling(true);
  run(1);
  return { ride: result.ride, run, file, wait: (ms: number) => (now += ms) };
}

describe("live Ride numbers", () => {
  it("is empty before anything is recorded", () => {
    const stats = liveStats(foldRideFile(ride().file.lines().slice(0, 1)));
    expect(stats).toMatchObject({
      elapsedSeconds: 0,
      averagePower: null,
      load: null,
      workKj: 0,
    });
  });

  it("derives average power, kJ and live Load from the samples with the shared calculation", () => {
    const { ride: r, run } = ride();
    run(60);
    const stats = liveStats(r.state);
    const expected = calculate(
      r.state.samples.map((s) => s.power),
      FTP,
    )!;
    expect(stats.averagePower).toBeCloseTo(expected.averagePower);
    expect(stats.workKj).toBeCloseTo(expected.workKj);
    expect(stats.load).toBeCloseTo(expected.load);
    expect(stats.averagePower).toBeGreaterThan(0);
  });

  it("shows live Load beside the planned Load, which a completed plan reaches", () => {
    const { ride: r } = ride();
    const planned = calculate(r.state.plan.watts!, FTP)!.load;
    expect(liveStats(r.state).plannedLoad).toBeCloseTo(planned);
    expect(planned).toBeGreaterThan(0);
  });

  it("counts elapsed time without Paused time and shows time remaining", () => {
    const { ride: r, run, wait } = ride();
    run(30);
    r.pause();
    wait(120_000);
    run(5);
    expect(liveStats(r.state).elapsedSeconds).toBe(r.state.samples.length);
    const before = liveStats(r.state);
    expect(before.elapsedSeconds).toBeLessThan(40);
    expect(before.remainingSeconds).toBe(180 - r.state.workoutSeconds);
    r.resume();
    run(10);
    const after = liveStats(r.state);
    expect(after.elapsedSeconds).toBeGreaterThan(before.elapsedSeconds);
    expect(after.elapsedSeconds).toBeLessThan(60);
  });

  it("gives the same numbers after a crash and rebuild from the Ride File", () => {
    const { ride: r, run, file } = ride();
    run(45);
    const rebuilt = liveStats(foldRideFile(file.lines()));
    expect(rebuilt).toEqual(liveStats(r.state));
  });
});
