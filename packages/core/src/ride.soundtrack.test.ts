import { describe, expect, it } from "vitest";
import {
  fakeMusicProvider,
  foldRideFile,
  type MusicSources,
  memoryRideFile,
  Ride,
  simulatedTurbo,
  type Track,
} from "./index.js";
import { parseRideLines } from "./ride.js";

const FTP = 200;
const tracks = (tier: string, durations: number[]): Track[] =>
  durations.map((d, i) => ({ id: `${tier}${i + 1}`, durationSeconds: d }));
const SOURCES: MusicSources = {
  easy: tracks("e", [100, 100, 100, 100]),
  steady: tracks("s", [100, 100, 100, 100]),
  hard: tracks("h", [100, 100, 100, 100]),
  "all-out": tracks("a", [100, 100, 100, 100]),
};

function ride(text: string, genre = "rock", sources = SOURCES) {
  const turbo = simulatedTurbo();
  const provider = fakeMusicProvider();
  let now = 1_700_000_000_000;
  const file = memoryRideFile();
  const result = Ride.start({
    name: "W",
    text,
    ftp: FTP,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file,
    music: { provider, genre, sources },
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
  const lines = () => parseRideLines(file.lines());
  const plays = () =>
    provider.commands.flatMap((c) => (c.type === "play" ? [c.trackId] : []));
  return { r, provider, run, lines, plays, file };
}

const FOUR_TIERS = "-4m 50%\n-4m 80%\n-4m 100%\n-4m 130%";

describe("the Soundtrack follows the Workout", () => {
  it("fills each tier from its Music Source, cutting the last track at the boundary", () => {
    const { run, provider, plays, lines } = ride(FOUR_TIERS);
    run(240);
    expect(plays()).toEqual(["e1", "e2", "e3", "s1"]);
    expect(provider.commands[0]).toEqual({
      type: "play",
      trackId: "e1",
      offset: 0,
    });
    const cut = provider.commands.findIndex(
      (c) => c.type === "play" && c.trackId === "s1",
    );
    expect(provider.commands[cut - 1]).toEqual({ type: "fadeOut" });
    const ends = lines().filter((l) => l.type === "track-end");
    expect(ends.map((e) => e.type === "track-end" && e.reason)).toEqual([
      "ended",
      "ended",
      "cut",
    ]);
  });

  it("plays a track to its end without a fade and replays the longest-ago track only once the tier has run out", () => {
    const { run, provider, plays } = ride("-20m 50%");
    run(399);
    expect(plays()).toEqual(["e1", "e2", "e3", "e4"]);
    expect(provider.commands.filter((c) => c.type === "fadeOut")).toEqual([]);
    run(200);
    expect(plays()).toEqual(["e1", "e2", "e3", "e4", "e1", "e2"]);
  });

  it("does not let a 20-second sprint cut the music", () => {
    const { run, plays } = ride("-3m 50%\n-20s 160%\n-3m 50%");
    run(300);
    expect(plays()).toEqual(["e1", "e2", "e3", "e4"]);
  });

  it("passes a Ramp through the tiers as its power rises, ignoring the Intensity Adjustment", () => {
    const { r, run, plays } = ride("-8m ramp 40-140%");
    for (let i = 0; i < 25; i++) r.adjust(1);
    run(479);
    const tiers = new Set(plays().map((id) => id[0]));
    expect(tiers).toEqual(new Set(["e", "s", "h", "a"]));
    expect(plays()[0]).toBe("e1");
  });

  it("the song for the next intensity starts when the interval starts, not at its countdown", () => {
    const { run, lines, plays } = ride(FOUR_TIERS);
    run(239);
    expect(plays()).toEqual(["e1", "e2", "e3"]);
    run(1);
    expect(plays()).toEqual(["e1", "e2", "e3", "s1"]);
    const start = lines().filter((l) => l.type === "track-start")[3];
    expect(start).toMatchObject({ trackId: "s1", workoutSecond: 240 });
    const natural = ride("-4m 50%\n-4m 80%");
    natural.run(99);
    expect(natural.plays()).toEqual(["e1"]);
    natural.run(1);
    expect(natural.plays()).toEqual(["e1", "e2"]);
    expect(
      natural.provider.commands.filter((c) => c.type === "fadeOut"),
    ).toEqual([]);
  });

  it("pauses at once and resumes the same track", () => {
    const { r, run, provider } = ride("-5m 50%");
    run(30);
    r.pause();
    expect(provider.commands.at(-1)).toEqual({ type: "pause" });
    r.resume();
    run(1);
    expect(provider.commands.at(-1)).toEqual({ type: "resume" });
    expect(provider.commands.filter((c) => c.type === "play")).toHaveLength(1);
  });

  it("keeps the track when a skip stays in the tier and changes it when the tier changes", () => {
    const { r, run, provider, plays } = ride("-2m 50%\n-2m 55%\n-2m 100%");
    run(30);
    r.skip();
    expect(provider.commands.filter((c) => c.type === "play")).toHaveLength(1);
    run(1);
    expect(plays()).toEqual(["e1"]);
    r.skip();
    expect(plays()).toEqual(["e1", "h1"]);
    expect(provider.commands.at(-2)).toEqual({ type: "fadeOut" });
  });

  it("does not repeat tracks already played when rebuilding after a skip", () => {
    const { r, run, plays } = ride("-4m 50%\n-2m 100%\n-4m 50%");
    run(150);
    r.skip();
    r.skip();
    run(1);
    expect(plays()).toEqual(["e1", "e2", "h1", "e3"]);
  });

  it("gives a Workout with no usable Zone the Steady tier", () => {
    const sources = { ...SOURCES };
    const { run, plays } = ride("-3m 50%", "rock", sources);
    run(5);
    expect(plays()[0]).toBe("e1");
  });

  it("records the plan, each track's starts on both clocks and how it ended", () => {
    const { run, lines } = ride("-4m 50%");
    run(100);
    const all = lines();
    const plan = all.find((l) => l.type === "soundtrack-plan");
    expect(plan).toMatchObject({ genre: "rock" });
    const start = all.filter((l) => l.type === "track-start");
    expect(start[1]).toMatchObject({ trackId: "e2", workoutSecond: 100 });
    expect(start[1]?.ts).toBeGreaterThan(0);
    expect(
      all.some((l) => l.type === "track-end" && l.reason === "ended"),
    ).toBe(true);
  });

  it("folds a Ride File with music lines exactly like one without", () => {
    const { run, file, r } = ride("-4m 50%");
    run(120);
    const plain = file
      .lines()
      .filter(
        (l) => !/"type":"(soundtrack-plan|track-start|track-end)"/.test(l),
      );
    const a = foldRideFile(file.lines());
    const b = foldRideFile(plain);
    expect({ ...a, lastTs: 0 }).toEqual({ ...b, lastTs: 0 });
    expect(r.state.workoutSeconds).toBe(a.workoutSeconds);
  });

  it("carries on silently when music fails, and records it", () => {
    const { run, provider, r, lines } = ride("-4m 50%");
    provider.fail("offline");
    run(150);
    expect(r.state.phase).toBe("riding");
    expect(provider.commands.filter((c) => c.type === "play")).toHaveLength(1);
    expect(
      lines().some((l) => l.type === "track-end" && l.reason === "failed"),
    ).toBe(true);
  });

  it("behaves as today with Genre Off or no connected provider", () => {
    const off = ride("-2m 50%", "off");
    off.run(10);
    expect(off.provider.commands).toEqual([]);
    expect(off.lines().some((l) => l.type === "soundtrack-plan")).toBe(false);
  });

  it("stops the music when the Workout ends", () => {
    const { run, provider, lines } = ride("-2m 50%");
    run(125);
    expect(provider.commands.at(-1)).toEqual({ type: "fadeOut" });
    expect(
      lines()
        .filter((l) => l.type === "track-end")
        .at(-1),
    ).toMatchObject({
      reason: "workout-over",
    });
  });

  it("carries on silently when the first track cannot play", () => {
    const turbo = simulatedTurbo();
    const provider = fakeMusicProvider();
    provider.failNextPlay("Premium needed");
    provider.setVolume(0.5);
    provider.setMuted(true);
    const file = memoryRideFile();
    const result = Ride.start({
      name: "W",
      text: "-2m 50%",
      ftp: FTP,
      turbo,
      heartRateStrap: null,
      clock: { now: () => 1 },
      file,
      music: { provider, genre: "rock", sources: SOURCES },
    });
    if (!result.ok) throw new Error(result.message);
    turbo.setPedalling(true);
    result.ride.tick();
    expect(provider.commands.map((c) => c.type)).toEqual([
      "setVolume",
      "setMuted",
    ]);
    expect(file.lines().some((l) => l.includes('"reason":"failed"'))).toBe(
      true,
    );
  });
});

describe("the countdown never changes the track", () => {
  it("keeps the old track through the whole countdown and changes it at the interval start", () => {
    const { run, plays } = ride(FOUR_TIERS);
    run(234);
    expect(plays()).toEqual(["e1", "e2", "e3"]);
    run(5);
    expect(plays()).toEqual(["e1", "e2", "e3"]);
    run(1);
    expect(plays()).toEqual(["e1", "e2", "e3", "s1"]);
  });

  it("a pause and resume during the countdown changes nothing, and the change still happens at the start", () => {
    const { r, run, plays } = ride(FOUR_TIERS);
    run(236);
    r.pause();
    run(10);
    r.resume();
    run(1);
    expect(plays()).toEqual(["e1", "e2", "e3"]);
    run(2);
    expect(plays()).toEqual(["e1", "e2", "e3"]);
    run(2);
    expect(plays()).toEqual(["e1", "e2", "e3", "s1"]);
  });

  it("very short intervals start each track once, never early", () => {
    const { run, plays } = ride("-3m 50%\n-8s 130%\n-8s 50%\n-3m 50%");
    run(200);
    const list = plays();
    expect(new Set(list).size).toBe(list.length);
    expect(list.filter((id) => id.startsWith("a"))).toEqual([]);
  });
});

describe("skip, Next song and crash Resume keep the music in step", () => {
  it("records that a skip into another tier cut the track", () => {
    const { r, run, lines } = ride("-2m 50%\n-2m 55%\n-2m 100%");
    run(30);
    r.skip();
    r.skip();
    expect(lines().find((l) => l.type === "track-end")).toMatchObject({
      trackId: "e1",
      reason: "skip",
    });
  });

  it("Next song swaps in an unplayed track from the same tier and keeps the boundary", () => {
    const { r, run, provider, plays, lines } = ride(FOUR_TIERS);
    run(30);
    expect(r.nextSong()).toEqual({ ok: true });
    expect(plays()).toEqual(["e1", "e2"]);
    expect(provider.commands.at(-2)).toEqual({ type: "fadeOut" });
    expect(lines().find((l) => l.type === "track-end")).toMatchObject({
      trackId: "e1",
      reason: "next-song",
    });
    run(300);
    expect(plays().slice(0, 5)).toEqual(["e1", "e2", "e3", "e4", "s1"]);
    const starts = lines().filter((l) => l.type === "track-start");
    expect(starts[4]).toMatchObject({ trackId: "s1", workoutSecond: 240 });
  });

  it("Next song is refused when Paused or when the tier has no other track", () => {
    const { r, run } = ride("-4m 50%");
    run(10);
    r.pause();
    expect(r.nextSong().ok).toBe(false);
    r.resume();
    run(1);
    for (let i = 0; i < 3; i++) expect(r.nextSong()).toEqual({ ok: true });
    expect(r.nextSong().ok).toBe(false);
  });

  it("volume and mute go straight to the provider and leave the Workout alone", () => {
    const { r, run, provider } = ride(FOUR_TIERS);
    run(10);
    const before = r.state.workoutSeconds;
    expect(r.setMusicVolume(0.4)).toEqual({ ok: true });
    expect(r.setMusicMuted(true)).toEqual({ ok: true });
    expect(provider.commands.slice(-2)).toEqual([
      { type: "setVolume", volume: 0.4 },
      { type: "setMuted", muted: true },
    ]);
    expect(r.musicLevel).toEqual({ volume: 0.4, muted: true });
    expect(r.state.workoutSeconds).toBe(before);
  });

  it("volume and mute are refused when the Ride has no music", () => {
    const { r } = ride(FOUR_TIERS, "off");
    expect(r.setMusicVolume(0.5).ok).toBe(false);
    expect(r.setMusicMuted(true).ok).toBe(false);
  });

  it("a crash-resumed Ride is silent until Resume, then starts a fresh track for the tier", () => {
    const a = ride("-2m 50%\n-2m 55%\n-2m 100%");
    a.run(130);
    const provider = fakeMusicProvider();
    const result = Ride.recover({
      file: a.file,
      clock: { now: () => 1_700_001_000_000 },
      music: { provider, genre: "rock", sources: SOURCES },
    });
    if (!result.ok) throw new Error(result.message);
    const r = result.ride;
    expect(r.state.phase).toBe("paused");
    expect(provider.commands).toEqual([]);
    expect(r.pairTurbo(simulatedTurbo()).ok).toBe(true);
    expect(provider.commands).toEqual([]);
    expect(r.resume()).toEqual({ ok: true });
    expect(provider.commands).toEqual([
      { type: "play", trackId: "e3", offset: 0 },
    ]);
    expect(
      a.lines().find((l) => l.type === "track-end" && l.reason === "crash"),
    ).toMatchObject({ trackId: "e2" });
  });

  describe("music problems", () => {
    const start = (problem?: "not-premium" | "signed-out" | "offline") => {
      const turbo = simulatedTurbo();
      const provider = fakeMusicProvider(false);
      if (problem) provider.problem = problem;
      const file = memoryRideFile();
      let now = 1_700_000_000_000;
      const result = Ride.start({
        name: "W",
        text: "-4m 50%",
        ftp: FTP,
        turbo,
        heartRateStrap: null,
        clock: { now: () => now },
        file,
        music: { provider, genre: "rock", sources: SOURCES },
      });
      if (!result.ok) throw new Error(result.message);
      turbo.setPedalling(true);
      const run = (n: number) => {
        for (let i = 0; i < n; i++) {
          now += 1000;
          result.ride.tick();
        }
      };
      run(30);
      const lines = parseRideLines(file.lines());
      return { ride: result.ride, provider, lines, run };
    };

    it.each(["not-premium", "signed-out", "offline"] as const)(
      "starts and runs in silence when the provider reports %s",
      (problem) => {
        const { ride, provider, lines } = start(problem);
        expect(ride.state.phase).toBe("riding");
        expect(ride.state.workoutSeconds).toBeGreaterThan(0);
        expect(provider.commands).toEqual([]);
        expect(ride.musicState).toMatchObject({
          status: "silent",
          reason: problem,
        });
        expect(lines.some((l) => l.type === "soundtrack-plan")).toBe(true);
        expect(lines.some((l) => l.type === "track-start")).toBe(false);
        expect(lines.find((l) => l.type === "music-stopped")).toMatchObject({
          reason: problem,
          workoutSecond: 0,
        });
      },
    );

    it("stays silent for a provider that gives no reason", () => {
      expect(start().ride.musicState).toMatchObject({
        status: "silent",
        reason: "unavailable",
      });
    });

    it("keeps the Ride unchanged when the provider fails part-way", () => {
      const { run, provider, r, lines } = ride("-4m 50%");
      run(50);
      provider.fail("Spotify lost the connection");
      run(50);
      expect(r.state.phase).toBe("riding");
      expect(r.state.workoutSeconds).toBeGreaterThanOrEqual(100);
      expect(r.musicState).toMatchObject({
        status: "silent",
        reason: "failed",
        message: "Spotify lost the connection",
      });
      const stopped = lines().find((l) => l.type === "music-stopped");
      expect(stopped).toMatchObject({ reason: "failed" });
      expect(
        stopped && "workoutSecond" in stopped && stopped.workoutSecond,
      ).toBeGreaterThanOrEqual(50);
    });

    it("says music is on while it plays and off without music", () => {
      expect(ride("-4m 50%").r.musicState).toEqual({ status: "on" });
      expect(ride("-4m 50%", "off").r.musicState).toEqual({ status: "off" });
    });
  });
});
