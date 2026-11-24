import { describe, expect, it } from "vitest";
import {
  memoryRideFile,
  Ride,
  simulatedTurbo,
  stepCountdown,
} from "./index.js";

function start(text: string) {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "W",
    text,
    ftp: 200,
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

const WORKOUT = "Warmup\n-60s 50%\n\nMain\n-30s 110%\n-30s 50%\n-30s 50%";

describe("Step countdown", () => {
  it("counts down the last seconds before a hard Step starts", () => {
    const { ride, run } = start(WORKOUT);
    expect(stepCountdown(ride.state)).toBeNull();
    run(55 - ride.state.workoutSeconds);
    expect(stepCountdown(ride.state)).toBe(5);
    run(3);
    expect(stepCountdown(ride.state)).toBe(2);
  });
  it("counts down before a hard Step ends into a recovery", () => {
    const { ride, run } = start(WORKOUT);
    run(85 - ride.state.workoutSeconds);
    expect(stepCountdown(ride.state)).toBe(5);
  });
  it("is quiet mid-Step, before an easy Step and while Paused", () => {
    const { ride, run } = start(WORKOUT);
    run(75 - ride.state.workoutSeconds);
    expect(stepCountdown(ride.state)).toBeNull();
    run(30);
    expect(stepCountdown(ride.state)).toBeNull();
    run(60 - ride.state.workoutSeconds);
    ride.pause();
    expect(stepCountdown(ride.state)).toBeNull();
  });
  it("follows a skipped Step", () => {
    const { ride, run } = start(WORKOUT);
    run(10);
    ride.skip();
    expect(ride.state.workoutSeconds).toBe(60);
    expect(stepCountdown(ride.state)).toBeNull();
  });
  it("follows an Intensity Adjustment that makes a Step hard", () => {
    const { ride, run } = start("Main\n-30s 85%\n-30s 50%");
    run(25 - ride.state.workoutSeconds);
    expect(stepCountdown(ride.state)).toBeNull();
    for (let i = 0; i < 8; i++) ride.adjustIntensity(1);
    expect(stepCountdown(ride.state)).toBe(5);
  });
});
