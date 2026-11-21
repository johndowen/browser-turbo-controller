import { describe, expect, it } from "vitest";
import {
  type FakeMusicProvider,
  fakeMusicProvider,
  type MusicSources,
  memoryRideFile,
  Ride,
  simulatedTurbo,
  type Track,
} from "./index.js";

const tracks = (tier: string): Track[] =>
  [1, 2, 3].map((i) => ({ id: `${tier}${i}`, durationSeconds: 100 }));
const sources = (prefix: string): MusicSources => ({
  easy: tracks(`${prefix}e`),
  steady: tracks(`${prefix}s`),
  hard: tracks(`${prefix}h`),
  "all-out": tracks(`${prefix}a`),
});

function riding(provider: FakeMusicProvider) {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const started = Ride.start({
    name: "W",
    text: "-30m 80%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: memoryRideFile(),
    music: { provider, genre: "rock", sources: sources("r") },
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  const ride = started.ride;
  const tick = (n: number) => {
    for (let i = 0; i < n; i++) {
      now += 1000;
      ride.tick();
    }
  };
  tick(20);
  return { ride, tick };
}

const audible = (p: FakeMusicProvider) => {
  let on = false;
  for (const c of p.commands) {
    if (c.type === "play" || c.type === "resume") on = true;
    if (c.type === "fadeOut" || c.type === "pause") on = false;
  }
  return on;
};

describe("the music player contract during an active Ride", () => {
  it("applies the Rider's volume and mute to the provider of a new genre", () => {
    const first = fakeMusicProvider();
    const { ride } = riding(first);
    ride.setMusicVolume(0.4);
    ride.setMusicMuted(true);
    const second = fakeMusicProvider();
    ride.setMusic({ provider: second, genre: "pop", sources: sources("p") });
    expect(ride.musicLevel).toEqual({ volume: 0.4, muted: true });
    expect(second.commands).toContainEqual({ type: "setVolume", volume: 0.4 });
    expect(second.commands).toContainEqual({ type: "setMuted", muted: true });
  });

  it("keeps pause and resume working after every genre change", () => {
    let provider = fakeMusicProvider();
    const { ride, tick } = riding(provider);
    for (const genre of ["pop", "rock", "pop", "rock"] as const) {
      provider = fakeMusicProvider();
      expect(
        ride.setMusic({ provider, genre, sources: sources(genre[0] ?? "x") }),
      ).toEqual({ ok: true });
      tick(5);
      expect(ride.musicPlayback).toBe("playing");
      expect(audible(provider)).toBe(true);
      expect(ride.pauseMusic()).toEqual({ ok: true });
      expect(ride.musicPlayback).toBe("stopped");
      expect(audible(provider)).toBe(false);
      expect(ride.playMusic()).toEqual({ ok: true });
      tick(5);
      expect(ride.musicPlayback).toBe("playing");
      expect(audible(provider)).toBe(true);
    }
  });

  it("changing genre while the Rider has paused the music leaves the state and the player in agreement", () => {
    const first = fakeMusicProvider();
    const { ride, tick } = riding(first);
    ride.pauseMusic();
    const second = fakeMusicProvider();
    ride.setMusic({ provider: second, genre: "pop", sources: sources("p") });
    tick(5);
    expect(audible(second)).toBe(ride.musicPlayback === "playing");
    expect(audible(first)).toBe(false);
  });

  it("silences the old genre and ignores its later failures", () => {
    const first = fakeMusicProvider();
    const { ride, tick } = riding(first);
    const second = fakeMusicProvider();
    ride.setMusic({ provider: second, genre: "pop", sources: sources("p") });
    tick(5);
    expect(audible(first)).toBe(false);
    first.fail("old player died");
    expect(ride.musicState).toEqual({ status: "on" });
    expect(ride.musicPlayback).toBe("playing");
  });

  it("can turn music off and start a genre again without losing control", () => {
    const first = fakeMusicProvider();
    const { ride, tick } = riding(first);
    expect(ride.turnMusicOff()).toEqual({ ok: true });
    expect(ride.musicPlayback).toBeNull();
    const second = fakeMusicProvider();
    expect(
      ride.setMusic({ provider: second, genre: "pop", sources: sources("p") }),
    ).toEqual({ ok: true });
    tick(5);
    expect(ride.musicPlayback).toBe("playing");
    expect(ride.pauseMusic()).toEqual({ ok: true });
    expect(audible(second)).toBe(false);
  });

  it("a genre that cannot connect leaves the Rider able to retry and play", () => {
    const first = fakeMusicProvider();
    const { ride, tick } = riding(first);
    const dead = fakeMusicProvider(false);
    dead.problem = "signed-out";
    ride.setMusic({ provider: dead, genre: "pop", sources: sources("p") });
    expect(ride.musicPlayback).toBe("stopped");
    const good = fakeMusicProvider();
    expect(
      ride.setMusic({ provider: good, genre: "rock", sources: sources("r") }),
    ).toEqual({ ok: true });
    tick(5);
    expect(ride.musicPlayback).toBe("playing");
    expect(audible(good)).toBe(true);
    expect(ride.playMusic()).toEqual({ ok: true });
  });
});
