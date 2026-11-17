import { describe, expect, it } from "vitest";
import { coachHeadsUp, memoryRideFile, Ride, simulatedTurbo } from "./index.js";

const WORKOUT = `Warmup\n-1m 50%\n\nSets 2x\n-30s 100%\n-30s 50%`;

function ride() {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "W",
    text: WORKOUT,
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

describe("Coach heads-up", () => {
  it("says nothing until 10 seconds before the next Step", () => {
    const { ride: r, run } = ride();
    run(30);
    expect(coachHeadsUp(r.state, new Set())).toBeNull();
  });
  it("names the target and the length of the coming Step", () => {
    const { ride: r, run } = ride();
    run(50);
    const cue = coachHeadsUp(r.state, new Set());
    expect(cue?.stepIndex).toBe(1);
    expect(cue?.text).toBe("Next: 30 seconds at 200 watts");
  });
  it("speaks each heads-up once", () => {
    const { ride: r, run } = ride();
    run(55);
    expect(coachHeadsUp(r.state, new Set([1]))).toBeNull();
  });
  it("speaks before a recovery Step too", () => {
    const { ride: r, run } = ride();
    run(80);
    expect(coachHeadsUp(r.state, new Set([1]))?.text).toBe(
      "Next: 30 seconds at 100 watts",
    );
  });
  it("is silent while Paused", () => {
    const { ride: r, run } = ride();
    run(55);
    r.pause();
    expect(coachHeadsUp(r.state, new Set())).toBeNull();
  });
});
