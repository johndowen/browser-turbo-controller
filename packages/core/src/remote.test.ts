import { describe, expect, it } from "vitest";
import {
  type ActionResult,
  applyRemoteCommand,
  encodeRemoteCommand,
  encodeRemoteStatus,
  encodeUpdateNeeded,
  memoryRideFile,
  parseRemoteMessage,
  REMOTE_VERSION,
  Ride,
  remoteStatus,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

const WORKOUT = `Warmup
-10m 50%`;

function riding() {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const clock = { now: () => now };
  const file = memoryRideFile();
  const result = Ride.start({
    name: "Test",
    text: WORKOUT,
    ftp: 200,
    turbo,
    heartRateStrap: simulatedHeartRateStrap(130),
    clock,
    file,
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      result.ride.tick();
    }
  };
  run(2);
  return { ride: result.ride, file, run, turbo, clock };
}

function recorder() {
  const acts: { label: string; result: ActionResult }[] = [];
  return {
    acts,
    act: (label: string, result: ActionResult) => acts.push({ label, result }),
  };
}

describe("the Remote's status", () => {
  it("says no Ride when there is none", () => {
    expect(remoteStatus(null).ride).toBeNull();
  });

  it("says riding, then Paused, then over", () => {
    const { ride } = riding();
    expect(remoteStatus(ride).ride).toMatchObject({
      paused: false,
      over: false,
    });
    ride.pause();
    expect(remoteStatus(ride).ride).toMatchObject({
      paused: true,
      over: false,
    });
    ride.resume();
    ride.finish();
    expect(remoteStatus(ride).ride).toMatchObject({
      paused: false,
      over: true,
    });
  });

  it("shows a Resumed Ride as Paused", () => {
    const { file, clock } = riding();
    const recovered = Ride.recover({ file, clock });
    if (!recovered.ok) throw new Error(recovered.message);
    expect(remoteStatus(recovered.ride).ride?.paused).toBe(true);
  });
});

describe("the Remote's readings", () => {
  it("carry the latest sample, the Target and the Step's Zone", () => {
    const { ride } = riding();
    const last = ride.state.samples[ride.state.samples.length - 1];
    const readings = remoteStatus(ride).ride?.readings;
    expect(readings?.power).toBe(last?.power ?? null);
    expect(readings?.heartRate).toBe(last?.heartRate ?? null);
    expect(readings?.cadence).toBe(last?.cadence ?? null);
    expect(readings?.target).toBe(100);
    expect(readings?.zone).toBe("Z1");
  });

  it("raise the Target with the Intensity Adjustment", () => {
    const { ride } = riding();
    ride.adjust(1);
    expect(remoteStatus(ride).ride?.readings.target).toBe(101);
  });

  it("are dashes when the Ride is over", () => {
    const { ride } = riding();
    ride.finish();
    expect(remoteStatus(ride).ride?.readings).toEqual({
      power: null,
      target: null,
      heartRate: null,
      cadence: null,
      zone: null,
    });
  });

  it("survive the wire and treat bad values as missing", () => {
    const { ride } = riding();
    const message = parseRemoteMessage(encodeRemoteStatus(remoteStatus(ride)));
    expect(message).toEqual({ kind: "status", status: remoteStatus(ride) });
    const bad = parseRemoteMessage(
      JSON.stringify({
        v: REMOTE_VERSION,
        type: "status",
        ride: {
          paused: false,
          over: false,
          adjustment: 0,
          lap: 0,
          step: null,
          readings: { power: "x", target: null, zone: 3 },
        },
      }),
    );
    expect(bad).toMatchObject({
      kind: "status",
      status: {
        ride: {
          readings: {
            power: null,
            target: null,
            heartRate: null,
            cadence: null,
            zone: null,
          },
        },
      },
    });
  });
});

describe("applying a Remote command", () => {
  it("Pause and Resume write the same Ride File lines as the on-screen actions", () => {
    const remote = riding();
    const screen = riding();
    const { act } = recorder();
    const before = remote.file.lines().length;
    expect(applyRemoteCommand(remote.ride, "pause", act)).toBe(true);
    screen.ride.pause();
    expect(applyRemoteCommand(remote.ride, "resume", act)).toBe(true);
    screen.ride.resume();
    expect(remote.file.lines().slice(before)).toEqual(
      screen.file.lines().slice(before),
    );
    expect(remote.ride.state.phase).toBe("riding");
  });

  it("reports the on-screen labels", () => {
    const { ride } = riding();
    const { acts, act } = recorder();
    applyRemoteCommand(ride, "pause", act);
    applyRemoteCommand(ride, "resume", act);
    expect(acts.map((a) => a.label)).toEqual(["Paused", "Resumed"]);
    expect(acts.every((a) => a.result.ok)).toBe(true);
  });

  it("a repeated or delayed Pause never resumes, and a repeated Resume never pauses", () => {
    const { ride, file } = riding();
    const { acts, act } = recorder();
    expect(applyRemoteCommand(ride, "resume", act)).toBe(false);
    expect(ride.state.phase).toBe("riding");
    applyRemoteCommand(ride, "pause", act);
    const lines = file.lines().length;
    expect(applyRemoteCommand(ride, "pause", act)).toBe(false);
    expect(ride.state.phase).toBe("paused");
    applyRemoteCommand(ride, "resume", act);
    expect(applyRemoteCommand(ride, "resume", act)).toBe(false);
    expect(ride.state.phase).toBe("riding");
    expect(acts).toHaveLength(2);
    expect(file.lines().length).toBeGreaterThan(lines);
  });

  it("does nothing once the Ride is over", () => {
    const { ride, file } = riding();
    ride.finish();
    const lines = file.lines().length;
    const { acts, act } = recorder();
    expect(applyRemoteCommand(ride, "pause", act)).toBe(false);
    expect(applyRemoteCommand(ride, "resume", act)).toBe(false);
    expect(acts).toEqual([]);
    expect(file.lines()).toHaveLength(lines);
  });

  it("can Resume a Resumed Ride", () => {
    const { file, clock } = riding();
    const recovered = Ride.recover({ file, clock });
    if (!recovered.ok) throw new Error(recovered.message);
    const { acts, act } = recorder();
    applyRemoteCommand(recovered.ride, "resume", act);
    expect(acts).toHaveLength(1);
    expect(acts[0]?.label).toBe("Resumed");
  });
});

describe("Intensity, Skip and Lap from the Remote", () => {
  it("raises and lowers like the on-screen buttons, with the same Ride File lines", () => {
    const remote = riding();
    const screen = riding();
    const { acts, act } = recorder();
    const before = remote.file.lines().length;
    applyRemoteCommand(remote.ride, "raise", act);
    applyRemoteCommand(remote.ride, "lower", act);
    applyRemoteCommand(remote.ride, "lower", act);
    screen.ride.adjust(1);
    screen.ride.adjust(-1);
    screen.ride.adjust(-1);
    expect(acts.map((a) => a.label)).toEqual([
      "Intensity raised",
      "Intensity lowered",
      "Intensity lowered",
    ]);
    expect(remote.file.lines().slice(before)).toEqual(
      screen.file.lines().slice(before),
    );
    expect(remoteStatus(remote.ride).ride?.adjustment).toBe(-1);
  });

  it("is refused at the limit, as on screen", () => {
    const { ride } = riding();
    const { acts, act } = recorder();
    for (let i = 0; i < 26; i++) applyRemoteCommand(ride, "raise", act);
    expect(remoteStatus(ride).ride?.adjustment).toBe(25);
    expect(acts.filter((a) => !a.result.ok)).toHaveLength(1);
  });

  it("Skip and Lap act once; a repeat aimed at an earlier Lap is ignored", () => {
    const { ride, file, run } = riding();
    run(5);
    const { acts, act } = recorder();
    const lap = remoteStatus(ride).ride?.lap;
    expect(applyRemoteCommand(ride, "skip", act, lap)).toBe(true);
    const lines = file.lines().length;
    expect(applyRemoteCommand(ride, "skip", act, lap)).toBe(false);
    expect(applyRemoteCommand(ride, "lap", act, lap)).toBe(false);
    expect(applyRemoteCommand(ride, "lap", act)).toBe(false);
    expect(file.lines()).toHaveLength(lines);
    const next = remoteStatus(ride).ride?.lap;
    expect(next).toBeGreaterThan(lap ?? 0);
    expect(applyRemoteCommand(ride, "lap", act, next)).toBe(true);
    expect(acts.map((a) => a.label)).toEqual(["Step skipped", "Lap added"]);
  });

  it("names the current Step with its time left", () => {
    const { ride, run } = riding();
    run(30);
    expect(remoteStatus(ride).ride?.step).toEqual({
      name: "Warmup",
      secondsLeft: 569,
    });
  });

  it("names repeats and the cool-down", () => {
    const turbo = simulatedTurbo();
    let now = 1_700_000_000_000;
    const result = Ride.start({
      name: "R",
      text: "Hard\n2x\n-1m 100%\n-1m 50%",
      ftp: 200,
      turbo,
      heartRateStrap: simulatedHeartRateStrap(130),
      clock: { now: () => now },
      file: memoryRideFile(),
    });
    if (!result.ok) throw new Error(result.message);
    turbo.setPedalling(true);
    const tick = (n: number) => {
      for (let i = 0; i < n; i++) {
        now += 1000;
        result.ride.tick();
      }
    };
    tick(10);
    const step = remoteStatus(result.ride).ride?.step;
    expect(step?.secondsLeft).toBe(51);
    expect(step?.name).toMatch(/1\/2/);
    tick(4 * 60);
    expect(remoteStatus(result.ride).ride?.step).toEqual({
      name: "Cool-down",
      secondsLeft: null,
    });
  });
});

describe("Remote messages", () => {
  it("round-trips commands and status", () => {
    expect(parseRemoteMessage(encodeRemoteCommand("pause"))).toEqual({
      kind: "command",
      command: "pause",
    });
    expect(parseRemoteMessage(encodeRemoteCommand("skip", 3))).toEqual({
      kind: "command",
      command: "skip",
      lap: 3,
    });
    const status = remoteStatus(riding().ride);
    expect(parseRemoteMessage(encodeRemoteStatus(status))).toEqual({
      kind: "status",
      status,
    });
  });

  it("asks for an update on an unknown version", () => {
    const text = JSON.stringify({
      v: REMOTE_VERSION + 1,
      type: "command",
      command: "pause",
    });
    expect(parseRemoteMessage(text)).toEqual({ kind: "update-needed" });
  });

  it("reads an update message and a no-Ride status", () => {
    expect(parseRemoteMessage(encodeUpdateNeeded())).toEqual({
      kind: "update-needed",
    });
    const none = remoteStatus(null);
    expect(parseRemoteMessage(encodeRemoteStatus(none))).toEqual({
      kind: "status",
      status: none,
    });
  });

  it("ignores a status with a malformed Ride", () => {
    const text = JSON.stringify({
      v: REMOTE_VERSION,
      type: "status",
      ride: { paused: "yes" },
    });
    expect(parseRemoteMessage(text)).toEqual({ kind: "ignored" });
  });

  it("ignores junk and Finish or Discard commands", () => {
    for (const text of [
      "nope",
      "[]",
      "{}",
      JSON.stringify({ v: REMOTE_VERSION, type: "command", command: "finish" }),
      JSON.stringify({
        v: REMOTE_VERSION,
        type: "command",
        command: "discard",
      }),
    ])
      expect(parseRemoteMessage(text)).toEqual({ kind: "ignored" });
  });
});
