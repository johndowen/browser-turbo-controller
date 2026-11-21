import { describe, expect, it } from "vitest";
import {
  fakeMusicProvider,
  type MusicSources,
  memoryRideFile,
  Ride,
  simulatedTurbo,
  type Track,
} from "./index.js";
import { parseRideLines } from "./ride.js";

const tracks = (tier: string, durations: number[]): Track[] =>
  durations.map((d, i) => ({ id: `${tier}${i + 1}`, durationSeconds: d }));
const sources = (prefix: string): MusicSources => ({
  easy: tracks(`${prefix}e`, [100, 100, 100]),
  steady: tracks(`${prefix}s`, [100, 100, 100]),
  hard: tracks(`${prefix}h`, [100, 100, 100]),
  "all-out": tracks(`${prefix}a`, [100, 100, 100]),
});

function ride(withMusic: boolean) {
  const turbo = simulatedTurbo();
  const provider = fakeMusicProvider();
  let now = 1_700_000_000_000;
  const file = memoryRideFile();
  const result = Ride.start({
    name: "W",
    text: "-10m 80%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file,
    ...(withMusic
      ? { music: { provider, genre: "rock", sources: sources("r") } }
      : {}),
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
  const plays = (p = provider) =>
    p.commands.flatMap((c) => (c.type === "play" ? [c.trackId] : []));
  return {
    r: result.ride,
    provider,
    run,
    plays,
    lines: () => parseRideLines(file.lines()),
  };
}

describe("music started or changed after the Ride has started", () => {
  it("starts music from off at the current point in the Workout", () => {
    const { r, run, plays, lines } = ride(false);
    run(150);
    const provider = fakeMusicProvider();
    expect(
      r.setMusic({ provider, genre: "pop", sources: sources("p") }),
    ).toEqual({ ok: true });
    expect(r.musicState).toEqual({ status: "on" });
    expect(plays(provider)).toEqual(["ps1"]);
    run(100);
    expect(plays(provider)).toEqual(["ps1", "ps2"]);
    const plan = lines().filter((l) => l.type === "soundtrack-plan");
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({ genre: "pop" });
    const first = plan[0]?.entries[0];
    expect(first?.startSecond).toBe(150);
  });

  it("swaps the rest of the Soundtrack when the genre changes", () => {
    const { r, run, provider, plays, lines } = ride(true);
    run(150);
    expect(plays()).toEqual(["rs1", "rs2"]);
    const next = fakeMusicProvider();
    r.setMusic({ provider: next, genre: "pop", sources: sources("p") });
    expect(provider.commands.map((c) => c.type)).not.toContain("fadeOut");
    expect(plays(next)).toEqual(["ps1"]);
    expect(r.nextSong()).toEqual({ ok: true });
    expect(plays(next)).toEqual(["ps1", "ps2"]);
    run(10);
    expect(plays()).toEqual(["rs1", "rs2"]);
    const kinds = lines().map((l) => l.type);
    expect(kinds.filter((k) => k === "soundtrack-plan")).toHaveLength(2);
    expect(lines()).toContainEqual(
      expect.objectContaining({
        type: "track-end",
        trackId: "rs2",
        reason: "genre-change",
      }),
    );
  });

  it("keeps Pause working after a mid-Ride start", () => {
    const { r, run } = ride(false);
    run(20);
    const provider = fakeMusicProvider();
    r.setMusic({ provider, genre: "pop", sources: sources("p") });
    r.pause();
    expect(provider.commands.at(-1)).toEqual({ type: "pause" });
  });

  it("turns music off", () => {
    const { r, run, provider } = ride(true);
    run(20);
    expect(r.turnMusicOff()).toEqual({ ok: true });
    expect(r.musicState).toEqual({ status: "off" });
    expect(provider.commands.at(-1)).toEqual({ type: "fadeOut" });
  });

  it("with no music service the Ride goes on and says why", () => {
    const { r, run } = ride(false);
    run(20);
    const provider = fakeMusicProvider(false);
    provider.problem = "signed-out";
    r.setMusic({ provider, genre: "pop", sources: sources("p") });
    expect(r.musicState).toMatchObject({
      status: "silent",
      reason: "signed-out",
    });
    run(20);
    expect(r.state.phase).toBe("riding");
  });

  it("a failed start is reported, never stops the Ride, and a retry resumes music", () => {
    const { r, run } = ride(false);
    run(20);
    const provider = fakeMusicProvider();
    provider.failNextPlay("Spotify could not be reached.");
    r.setMusic({ provider, genre: "pop", sources: sources("p") });
    expect(r.musicState).toMatchObject({
      status: "silent",
      reason: "failed",
      message: "Spotify could not be reached.",
    });
    expect(r.state.phase).toBe("riding");
    const again = fakeMusicProvider();
    r.setMusic({ provider: again, genre: "pop", sources: sources("p") });
    expect(r.musicState).toEqual({ status: "on" });
    expect(again.commands).toContainEqual(
      expect.objectContaining({ type: "play" }),
    );
  });
});

describe("ducking music for the Coach", () => {
  it("lowers the music, then returns it to the Rider's volume", () => {
    const { r, provider } = ride(true);
    r.setMusicVolume(0.8);
    r.duckMusic(true);
    r.duckMusic(false);
    const volumes = provider.commands.flatMap((c) =>
      c.type === "setVolume" ? [c.volume] : [],
    );
    expect(volumes.slice(-3)).toEqual([0.8, 0.24, 0.8]);
    expect(r.musicLevel.volume).toBe(0.8);
  });
  it("does nothing when there is no music", () => {
    const { r } = ride(false);
    expect(() => r.duckMusic(true)).not.toThrow();
  });
});

describe("music never goes silent when an intensity runs out of songs", () => {
  it("In a Ride longer than the songs available for one intensity, music plays to the end of that Ride", () => {
    const { run, plays, lines } = ride(true);
    run(560);
    expect(plays().length).toBeGreaterThan(3);
    expect(lines().some((l) => l.type === "music-stopped")).toBe(false);
  });

  it("A replayed song is the one that was played longest ago in that Ride, and never the song that just finished", () => {
    const { run, plays, lines } = ride(true);
    run(560);
    const played = plays();
    const steady = played.filter((id) => id.startsWith("rs"));
    expect(steady.length).toBeGreaterThan(3);
    expect(steady.slice(0, 3)).toEqual(["rs1", "rs2", "rs3"]);
    expect(steady.slice(3)).toEqual(
      ["rs1", "rs2", "rs3"].slice(0, steady.length - 3),
    );
    for (let i = 1; i < played.length; i++)
      expect(played[i]).not.toBe(played[i - 1]);
    expect(lines().some((l) => l.type === "music-stopped")).toBe(false);
  });

  it("The Rider is not shown an error, and the Ride is not interrupted", () => {
    const { run, lines } = ride(true);
    run(560);
    expect(lines().some((l) => /error|failed|stopped/.test(l.type))).toBe(
      false,
    );
  });
});
