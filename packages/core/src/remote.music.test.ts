import { describe, expect, it } from "vitest";
import {
  type ActionResult,
  applyRemoteCommand,
  encodeRemoteCommand,
  encodeRemoteStatus,
  fakeMusicProvider,
  memoryRideFile,
  parseRemoteMessage,
  Ride,
  remoteStatus,
  simulatedTurbo,
} from "./index.js";

const tracks = (tier: string) =>
  [1, 2, 3, 4].map((i) => ({ id: `${tier}${i}`, durationSeconds: 100 }));
const SOURCES = {
  easy: tracks("e"),
  steady: tracks("s"),
  hard: tracks("h"),
  "all-out": tracks("a"),
};

function riding(genre = "rock") {
  const turbo = simulatedTurbo();
  const provider = fakeMusicProvider();
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "W",
    text: "-20m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: memoryRideFile(),
    music: { provider, genre, sources: SOURCES },
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 2; i++) {
    now += 1000;
    result.ride.tick();
  }
  return { ride: result.ride, provider };
}

const recorder = () => {
  const acts: { label: string; result: ActionResult }[] = [];
  return {
    acts,
    act: (label: string, result: ActionResult) => acts.push({ label, result }),
  };
};

describe("the Remote's music controls", () => {
  it("are offered only with a Soundtrack", () => {
    expect(remoteStatus(riding().ride).ride?.music).toEqual({
      volume: expect.any(Number),
      muted: false,
    });
    expect(remoteStatus(riding("off").ride).ride?.music).toBeNull();
  });

  it("survive the wire", () => {
    const status = remoteStatus(riding().ride);
    expect(parseRemoteMessage(encodeRemoteStatus(status))).toEqual({
      kind: "status",
      status,
    });
  });

  it("set Volume as an explicit value, clamped like the Ride screen", () => {
    const { ride } = riding();
    const { acts, act } = recorder();
    expect(applyRemoteCommand(ride, "volume", act, undefined, 0.4)).toBe(true);
    applyRemoteCommand(ride, "volume", act, undefined, 0.4);
    expect(ride.musicLevel.volume).toBe(0.4);
    applyRemoteCommand(ride, "volume", act, undefined, 7);
    expect(ride.musicLevel.volume).toBe(1);
    expect(acts.every((a) => a.result.ok)).toBe(true);
  });

  it("ignore a volume command with no value", () => {
    const { ride } = riding();
    expect(applyRemoteCommand(ride, "volume", recorder().act)).toBe(false);
  });

  it("mute and unmute explicitly, so a repeated message changes nothing", () => {
    const { ride, provider } = riding();
    const { acts, act } = recorder();
    applyRemoteCommand(ride, "mute", act);
    applyRemoteCommand(ride, "mute", act);
    expect(ride.musicLevel.muted).toBe(true);
    applyRemoteCommand(ride, "unmute", act);
    applyRemoteCommand(ride, "unmute", act);
    expect(ride.musicLevel.muted).toBe(false);
    expect(acts.map((a) => a.label)).toEqual([
      "Muted",
      "Muted",
      "Unmuted",
      "Unmuted",
    ]);
    expect(provider.commands.length).toBeGreaterThan(0);
  });

  it("play the Next song and report a refusal like the Ride screen", () => {
    const { ride } = riding();
    const { acts, act } = recorder();
    applyRemoteCommand(ride, "next-song", act);
    expect(acts[0]).toEqual({ label: "Next song", result: { ok: true } });
    for (let i = 0; i < 5; i++) applyRemoteCommand(ride, "next-song", act);
    expect(acts.at(-1)?.result.ok).toBe(false);
  });

  it("do nothing without a Soundtrack", () => {
    const { ride } = riding("off");
    const { acts, act } = recorder();
    expect(applyRemoteCommand(ride, "mute", act)).toBe(false);
    expect(applyRemoteCommand(ride, "next-song", act)).toBe(false);
    expect(applyRemoteCommand(ride, "volume", act, undefined, 0.5)).toBe(false);
    expect(acts).toEqual([]);
  });

  it("never let a music failure reach the Ride or other controls", () => {
    const { ride, provider } = riding();
    provider.setMuted = () => {
      throw new Error("player gone");
    };
    const { acts, act } = recorder();
    expect(() => applyRemoteCommand(ride, "mute", act)).not.toThrow();
    expect(acts[0]?.result.ok).toBe(false);
    expect(applyRemoteCommand(ride, "pause", act)).toBe(true);
    expect(ride.state.phase).toBe("paused");
  });

  it("carry the value on the wire", () => {
    expect(
      parseRemoteMessage(encodeRemoteCommand("volume", undefined, 0.3)),
    ).toEqual({ kind: "command", command: "volume", value: 0.3 });
    expect(parseRemoteMessage(encodeRemoteCommand("mute"))).toEqual({
      kind: "command",
      command: "mute",
    });
  });
});
