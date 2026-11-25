import { describe, expect, it } from "vitest";
import {
  memoryRideFile,
  Ride,
  simulatedTurbo,
  stepCountdown,
} from "./index.js";

function start(text: string, ftp = 276) {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "W",
    text,
    ftp,
    turbo,
    heartRateStrap: null,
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
  return { ride: result.ride, run };
}

const WORKOUT =
  "Warmup\n-60s 50%\n\nTempo\n-30s 83%\n\nRecovery\n-30s 50%\n\nTempo\n-30s 83%\n\nCooldown\n-60s 40%";

const shows = (
  run: (s: number) => void,
  ride: ReturnType<typeof start>["ride"],
  at: number,
) => {
  run(at - ride.state.workoutSeconds);
  return stepCountdown(ride.state);
};

describe("Step countdown", () => {
  it("for a Warm-up, Tempo, Recovery, Tempo, Cool-down workout at FTP 276 W, a countdown shows before each Tempo starts and before each Tempo ends, and does not show for the warm-up, recovery or cool-down; the boundary shows once as the interval starting", () => {
    const { ride, run } = start(WORKOUT);
    expect(shows(run, ride, 54)).toBeNull();
    expect(shows(run, ride, 55)).toBe(5);
    expect(shows(run, ride, 59)).toBe(1);
    expect(shows(run, ride, 60)).toBeNull();
    expect(shows(run, ride, 84)).toBeNull();
    expect(shows(run, ride, 85)).toBe(5);
    expect(shows(run, ride, 89)).toBe(1);
    expect(shows(run, ride, 90)).toBeNull();
    expect(shows(run, ride, 115)).toBe(5);
    expect(shows(run, ride, 120)).toBeNull();
    expect(shows(run, ride, 145)).toBe(5);
    expect(shows(run, ride, 150)).toBeNull();
    expect(shows(run, ride, 205)).toBeNull();
  });
  it("No percent-of-FTP threshold is used by the countdown. A test fails on the old 91% rule for a Step at 83% of FTP.", () => {
    const { ride, run } = start("Tempo\n-30s 83%\n\nRecovery\n-30s 50%");
    expect(shows(run, ride, 25)).toBe(5);
  });
  it("is quiet mid-Step", () => {
    const { ride, run } = start("Warmup\n-60s 50%\n\nMain\n-30s 110%");
    expect(shows(run, ride, 40)).toBeNull();
  });
  it("a Ride paused inside the last 5 seconds shows the frozen number and resuming continues it", () => {
    const { ride, run } = start("Warmup\n-60s 50%\n\nMain\n-30s 110%");
    run(58 - ride.state.workoutSeconds);
    ride.pause();
    expect(stepCountdown(ride.state)).toBe(2);
    run(5);
    expect(stepCountdown(ride.state)).toBe(2);
    ride.resume();
    run(1);
    expect(stepCountdown(ride.state)).toBe(1);
  });
  it("a skipped Step still gives the right number", () => {
    const { ride, run } = start("Warmup\n-60s 50%\n\nMain\n-30s 110%");
    run(10);
    ride.skip();
    expect(ride.state.workoutSeconds).toBe(60);
    expect(stepCountdown(ride.state)).toBeNull();
  });
  it("an Intensity Adjustment still gives the right number", () => {
    const { ride, run } = start("Main\n-30s 85%\n-30s 50%");
    run(25 - ride.state.workoutSeconds);
    expect(stepCountdown(ride.state)).toBe(5);
    for (let i = 0; i < 8; i++) ride.adjustIntensity(1);
    expect(stepCountdown(ride.state)).toBe(5);
  });
});
