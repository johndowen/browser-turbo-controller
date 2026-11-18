import { describe, expect, it } from "vitest";
import {
  fakeMusicProvider,
  type MusicSources,
  memoryRideFile,
  Ride,
  simulatedTurbo,
  type Track,
} from "./index.js";

const tracks = (tier: string, durations: number[]): Track[] =>
  durations.map((d, i) => ({ id: `${tier}${i + 1}`, durationSeconds: d }));
const SOURCES: MusicSources = {
  easy: tracks("e", [100, 100, 100]),
  steady: tracks("s", [100, 100, 100]),
  hard: tracks("h", [100, 100, 100]),
  "all-out": tracks("a", [100, 100, 100]),
};

function ride(text = "-4m 50%\n-4m 80%") {
  const turbo = simulatedTurbo();
  const provider = fakeMusicProvider();
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "W",
    text,
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: memoryRideFile(),
    music: { provider, genre: "rock", sources: SOURCES },
  });
  if (!result.ok) throw new Error(result.message);
  const r = result.ride;
  turbo.setPedalling(true);
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      r.tick();
    }
  };
  run(1);
  const plays = () =>
    provider.commands.flatMap((c) => (c.type === "play" ? [c.trackId] : []));
  return { r, run, provider, plays, turbo };
}

describe("the Rider can start the music at any moment if it stops", () => {
  it("reports the music as playing while a song plays", () => {
    const { r } = ride();
    expect(r.musicPlayback).toBe("playing");
  });

  it("reports the music as stopped after the Rider pauses it", () => {
    const { r, run } = ride();
    run(10);
    expect(r.pauseMusic().ok).toBe(true);
    expect(r.musicPlayback).toBe("stopped");
    run(5);
    expect(r.musicPlayback).toBe("stopped");
  });

  it("plays the song that belongs at the current moment after a pause", () => {
    const { r, run, plays } = ride();
    run(10);
    r.pauseMusic();
    run(250);
    expect(r.playMusic().ok).toBe(true);
    expect(r.musicPlayback).toBe("playing");
    expect(plays().at(-1)?.startsWith("s")).toBe(true);
  });

  it("shows Play when the Rider pauses late in the Workout and plays the current song", () => {
    const { r, run, plays } = ride("-4m 50%\n-4m 80%");
    run(240);
    r.pauseMusic();
    expect(r.musicPlayback).toBe("stopped");
    expect(r.playMusic().ok).toBe(true);
    expect(r.musicPlayback).toBe("playing");
    expect(plays().at(-1)?.startsWith("s")).toBe(true);
  });

  it("leaves the Ride, its clock and the Turbo unaffected", () => {
    const { r, run } = ride();
    run(10);
    const before = r.state.workoutSeconds;
    const phase = r.state.phase;
    r.pauseMusic();
    r.playMusic();
    expect(r.state.workoutSeconds).toBe(before);
    expect(r.state.phase).toBe(phase);
    run(5);
    expect(r.state.workoutSeconds).toBe(before + 5);
  });

  it("offers Play after a music error and plays when pressed", () => {
    const { r, run, provider, plays } = ride();
    provider.fail("Spotify dropped.");
    expect(r.musicState.status).toBe("silent");
    expect(r.musicPlayback).toBe("stopped");
    const before = plays().length;
    expect(r.playMusic().ok).toBe(true);
    expect(r.musicState.status).toBe("on");
    run(1);
    expect(plays().length).toBeGreaterThan(before);
    expect(r.musicPlayback).toBe("playing");
  });

  it("refuses Play when no music was ever chosen", () => {
    const turbo = simulatedTurbo();
    const result = Ride.start({
      name: "W",
      text: "-4m 50%",
      ftp: 200,
      turbo,
      heartRateStrap: null,
      clock: { now: () => 1_700_000_000_000 },
      file: memoryRideFile(),
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.ride.playMusic().ok).toBe(false);
  });
});
