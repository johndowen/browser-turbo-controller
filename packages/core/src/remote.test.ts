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
    expect(remoteStatus(ride).ride).toEqual({ paused: false, over: false });
    ride.pause();
    expect(remoteStatus(ride).ride).toEqual({ paused: true, over: false });
    ride.resume();
    ride.finish();
    expect(remoteStatus(ride).ride).toEqual({ paused: false, over: true });
  });

  it("shows a Resumed Ride as Paused", () => {
    const { file, clock } = riding();
    const recovered = Ride.recover({ file, clock });
    if (!recovered.ok) throw new Error(recovered.message);
    expect(remoteStatus(recovered.ride).ride?.paused).toBe(true);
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

describe("Remote messages", () => {
  it("round-trips commands and status", () => {
    expect(parseRemoteMessage(encodeRemoteCommand("pause"))).toEqual({
      kind: "command",
      command: "pause",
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
