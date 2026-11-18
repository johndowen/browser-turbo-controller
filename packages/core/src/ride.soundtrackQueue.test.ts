import { describe, expect, it } from "vitest";
import {
  fakeMusicProvider,
  type MusicSources,
  memoryRideFile,
  Ride,
  simulatedTurbo,
  type Track,
} from "./index.js";

const tracks = (tier: string): Track[] =>
  [1, 2, 3, 4, 5, 6, 7].map((n) => ({
    id: `${tier}${n}`,
    durationSeconds: 60,
    title: `${tier} song ${n}`,
    artist: `${tier} artist`,
  }));
const SOURCES: MusicSources = {
  easy: tracks("e"),
  steady: tracks("s"),
  hard: tracks("h"),
  "all-out": tracks("a"),
};

function ride(text: string, withMusic = true) {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "W",
    text,
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: memoryRideFile(),
    ...(withMusic
      ? {
          music: {
            provider: fakeMusicProvider(),
            genre: "rock",
            sources: SOURCES,
          },
        }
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
  return { r: result.ride, run };
}

describe("the Ride's music queue", () => {
  it("shows the song playing now with its artist and time left", () => {
    const { r, run } = ride("-10m 50%");
    run(19);
    expect(r.soundtrackQueue?.now).toMatchObject({
      title: "e song 1",
      artist: "e artist",
      secondsLeft: 41,
    });
  });

  it("lists at least the next five songs with title, artist and intensity", () => {
    const { r } = ride("-10m 50%");
    const up = r.soundtrackQueue?.upcoming ?? [];
    expect(up.length).toBeGreaterThanOrEqual(5);
    expect(up[0]).toMatchObject({
      title: "e song 2",
      artist: "e artist",
      tier: "easy",
      startsInSeconds: 60,
    });
  });

  it("changes the list after a skipped Step", () => {
    const { r } = ride("-5m 50%\n-5m 100%");
    expect(r.soundtrackQueue?.upcoming.at(-1)?.tier).toBe("hard");
    r.skip();
    expect(r.soundtrackQueue?.now?.tier).toBe("hard");
  });

  it("passes through the intensities as a Ramp raises the effort", () => {
    const { r } = ride("-8m ramp 40-140%");
    const tiers = new Set(r.soundtrackQueue?.upcoming.map((s) => s.tier));
    expect(tiers).toEqual(new Set(["easy", "steady", "hard", "all-out"]));
  });

  it("has no queue with music off", () => {
    const { r } = ride("-10m 50%", false);
    expect(r.soundtrackQueue).toBeNull();
  });
});
