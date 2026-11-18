import { describe, expect, it } from "vitest";
import {
  COACH_LINES,
  coachHeadsUp,
  memoryRideFile,
  newCoachHistory,
  Ride,
  simulatedTurbo,
} from "./index.js";

const withAnnounced = (...steps: number[]) => ({
  ...newCoachHistory(),
  announced: new Set(steps),
});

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
    expect(coachHeadsUp(r.state, newCoachHistory())).toBeNull();
  });
  it("says a fixed heads-up line with no number in it before an interval", () => {
    const { ride: r, run } = ride();
    run(50);
    const cue = coachHeadsUp(r.state, newCoachHistory());
    expect(cue?.stepIndex).toBe(1);
    expect(COACH_LINES.headsUp.encouraging).toContain(cue?.text);
  });
  it("speaks each heads-up once", () => {
    const { ride: r, run } = ride();
    run(55);
    expect(coachHeadsUp(r.state, withAnnounced(1))).toBeNull();
  });
  it("says nothing before an easy recovery Step", () => {
    const { ride: r, run } = ride();
    run(80);
    expect(coachHeadsUp(r.state, withAnnounced(1))).toBeNull();
  });
  it("is silent while Paused", () => {
    const { ride: r, run } = ride();
    run(55);
    r.pause();
    expect(coachHeadsUp(r.state, newCoachHistory())).toBeNull();
  });
});
