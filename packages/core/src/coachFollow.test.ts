import { describe, expect, it } from "vitest";
import {
  afterCue,
  applyRemoteCommand,
  type CoachCue,
  coachCue,
  encodeRemoteStatus,
  memoryRideFile,
  newCoachHistory,
  parseRemoteMessage,
  Ride,
  remoteStatus,
  simulatedTurbo,
} from "./index.js";

const WORKOUT = `Main\n-1m 100%\n\nRecover\n-1m 50%\n\nHard\n-1m 120%`;

function session(workout = WORKOUT) {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "W",
    text: workout,
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: memoryRideFile(),
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  turbo.setPower(200);
  let history = newCoachHistory();
  const spoken: CoachCue[] = [];
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      result.ride.tick();
      const cue = coachCue(result.ride.state, history, null);
      if (cue) {
        history = afterCue(history, cue, result.ride.state.workoutSeconds);
        spoken.push(cue);
      }
    }
  };
  return { ride: result.ride, run, spoken, turbo };
}

describe("Coach follows the Ride", () => {
  it("judges power against the adjusted target after an Intensity Adjustment", () => {
    const s = session("Main\n-5m 100%");
    s.turbo.setPower(100);
    s.run(3);
    for (let i = 0; i < 25; i++) s.ride.adjust(1);
    s.run(60);
    expect(s.spoken.some((c) => c.kind === "powerBelow")).toBe(true);
  });

  it("cues the Step the Rider is in after a Step is skipped", () => {
    const s = session();
    s.run(20);
    s.ride.skip();
    const before = s.spoken.length;
    s.run(2);
    expect(s.spoken.slice(before).filter((c) => c.kind === "release")).toEqual(
      [],
    );
    s.run(50);
    expect(s.spoken.slice(before).every((c) => c.stepIndex >= 1)).toBe(true);
    expect(s.spoken.at(-1)?.stepIndex).toBe(2);
  });

  it("is silent while a recovered Ride is Paused and resumes with the Ride", () => {
    const s = session();
    s.run(5);
    s.ride.pause();
    const before = s.spoken.length;
    s.run(60);
    expect(s.spoken.length).toBe(before);
    s.ride.resume();
    s.run(60);
    expect(s.spoken.length).toBeGreaterThan(before);
  });

  it("reports the Coach and takes Coach commands from the Remote", () => {
    const s = session();
    const calls: string[] = [];
    const coach = {
      on: false,
      volume: 1,
      set: (on: boolean | undefined, volume: number | undefined) =>
        calls.push(`${on}:${volume}`),
    };
    const status = remoteStatus(s.ride, { on: false, volume: 1 });
    expect(status.ride?.coach).toEqual({ on: false, volume: 1 });
    const parsed = parseRemoteMessage(encodeRemoteStatus(status));
    expect(parsed.kind === "status" && parsed.status.ride?.coach).toEqual({
      on: false,
      volume: 1,
    });
    const act = () => undefined;
    expect(
      applyRemoteCommand(s.ride, "coach-on", act, undefined, undefined, coach),
    ).toBe(true);
    expect(
      applyRemoteCommand(s.ride, "coach-volume", act, undefined, 0.5, coach),
    ).toBe(true);
    expect(
      applyRemoteCommand(s.ride, "coach-off", act, undefined, undefined, coach),
    ).toBe(true);
    expect(calls).toEqual([
      "true:undefined",
      "undefined:0.5",
      "false:undefined",
    ]);
    expect(applyRemoteCommand(s.ride, "coach-on", act)).toBe(false);
  });
});
