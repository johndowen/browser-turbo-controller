declare function setTimeout(fn: () => void, ms: number): unknown;

import { describe, expect, it } from "vitest";
import {
  fakeTokenPlayer,
  type MusicSources,
  memoryRideFile,
  PlayerMusicProvider,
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

describe("changing the genre mid-Ride on a real player", () => {
  it("leaves the new genre playing once the old provider has faded out", async () => {
    const player = fakeTokenPlayer();
    const provider = () =>
      new PlayerMusicProvider({
        token: async () => "t",
        player,
        wait: (ms) => new Promise((r) => setTimeout(r, ms / 100)),
        signedOut: () => new Error("signed out"),
        describe: String,
      });
    const turbo = simulatedTurbo();
    let now = 1_700_000_000_000;
    const result = Ride.start({
      name: "W",
      text: "-10m 80%",
      ftp: 200,
      turbo,
      heartRateStrap: null,
      clock: { now: () => now },
      file: memoryRideFile(),
      music: { provider: provider(), genre: "rock", sources: sources("r") },
    });
    if (!result.ok) throw new Error(result.message);
    turbo.setPedalling(true);
    for (let i = 0; i < 20; i++) {
      now += 1000;
      result.ride.tick();
    }
    await new Promise<void>((r) => setTimeout(r, 50));
    expect(
      result.ride.setMusic({
        provider: provider(),
        genre: "pop",
        sources: sources("p"),
      }),
    ).toEqual({ ok: true });
    await new Promise<void>((r) => setTimeout(r, 200));
    const kinds = player.calls.filter((c) => c.type !== "setVolume");
    const last = kinds[kinds.length - 1];
    expect(last).toMatchObject({ type: "play" });
    expect(last).toMatchObject({ trackId: expect.stringMatching(/^p/) });
  });
});
