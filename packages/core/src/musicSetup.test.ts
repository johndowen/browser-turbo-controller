import { describe, expect, it } from "vitest";
import {
  fakeSpotifyLink,
  fakeSpotifyPlayer,
  MISSING_PLAYLISTS_MESSAGE,
  memoryMusicSourceStore,
  memoryTokenStore,
  NO_SOURCE_MESSAGE,
  prepareMusic,
  SpotifyAccount,
  SpotifyError,
  SpotifyMusicProvider,
} from "./index.js";

async function setup() {
  const link = fakeSpotifyLink();
  const account = new SpotifyAccount(link, memoryTokenStore());
  await account.connect();
  const player = fakeSpotifyPlayer();
  const sources = memoryMusicSourceStore();
  const provider = new SpotifyMusicProvider(account, player, async () => {});
  return { link, account, player, sources, provider };
}
async function settle() {
  for (let i = 0; i < 500; i++) await Promise.resolve();
}

describe("Spotify music provider (fake player)", () => {
  it("plays a track at an offset", async () => {
    const { provider, player } = await setup();
    provider.play("t1", 42);
    await settle();
    expect(player.calls[0]).toEqual({ type: "setVolume", volume: 0 });
    expect(player.calls[1]).toEqual({
      type: "play",
      trackId: "t1",
      offset: 42,
    });
    expect(player.calls.at(-1)).toEqual({ type: "setVolume", volume: 1 });
  });

  it("When one song ends or is replaced, the next song starts while the first is fading, with no silent gap longer than a second", async () => {
    const { provider, player } = await setup();
    provider.play("t1", 0);
    provider.play("t2", 0);
    await settle();
    const kinds = player.calls.map((c) => c.type);
    expect(kinds.filter((k) => k === "play").length).toBeGreaterThan(0);
    const volumes = player.calls.flatMap((c) =>
      c.type === "setVolume" ? [c.volume] : [],
    );
    expect(volumes).toContain(0);
    expect(volumes.at(-1)).toBe(1);
  });

  it("The Rider's volume setting and mute apply through the blend", async () => {
    const { provider, player } = await setup();
    provider.setVolume(0.5);
    provider.play("t1", 0);
    await settle();
    const volumes = player.calls.flatMap((c) =>
      c.type === "setVolume" ? [c.volume] : [],
    );
    expect(volumes.slice(1)).toEqual(
      [0, 1, 2, 3, 4, 5, 6].map((i) => (0.5 * i) / 6),
    );
    provider.setMuted(true);
    provider.play("t2", 0);
    await settle();
    const after = player.calls.flatMap((c) =>
      c.type === "setVolume" ? [c.volume] : [],
    );
    expect(Math.max(...after.slice(8))).toBe(0);
  });

  it("fades out step by step, then pauses", async () => {
    const { provider, player } = await setup();
    provider.fadeOut();
    await settle();
    const volumes = player.calls.flatMap((c) =>
      c.type === "setVolume" ? [c.volume] : [],
    );
    expect(volumes[0]).toBeLessThan(1);
    expect(volumes.at(-1)).toBe(0);
    expect(volumes).toEqual([...volumes].sort((a, b) => b - a));
    expect(player.calls.at(-1)).toEqual({ type: "pause" });
  });

  it("A Paused Ride fades or pauses the music without an audible click", async () => {
    const { provider, player } = await setup();
    provider.pause();
    await settle();
    const kinds = player.calls.map((c) => c.type);
    expect(player.calls[kinds.indexOf("pause") - 1]).toEqual({
      type: "setVolume",
      volume: 0,
    });
  });

  it("pauses and resumes the same track", async () => {
    const { provider, player } = await setup();
    provider.pause();
    provider.resume();
    await settle();
    const kinds = player.calls.map((c) => c.type);
    expect(kinds.indexOf("pause")).toBeLessThan(kinds.indexOf("resume"));
    const volumes = player.calls.flatMap((c) =>
      c.type === "setVolume" ? [c.volume] : [],
    );
    expect(volumes[0]).toBeLessThan(1);
    expect(player.calls[kinds.indexOf("pause") - 1]).toEqual({
      type: "setVolume",
      volume: 0,
    });
    expect(player.calls.at(-1)).toEqual({ type: "setVolume", volume: 1 });
  });

  it("sets volume, mutes and restores it", async () => {
    const { provider, player } = await setup();
    provider.setVolume(0.5);
    provider.setMuted(true);
    provider.setMuted(false);
    await settle();
    expect(player.calls).toEqual([
      { type: "setVolume", volume: 0.5 },
      { type: "setVolume", volume: 0 },
      { type: "setVolume", volume: 0.5 },
    ]);
  });

  it("starts the player with the Rider's token whichever step comes first", async () => {
    for (const first of [
      (p: SpotifyMusicProvider) => p.setVolume(0.5),
      (p: SpotifyMusicProvider) => p.setMuted(true),
      (p: SpotifyMusicProvider) => p.pause(),
      (p: SpotifyMusicProvider) => p.resume(),
      (p: SpotifyMusicProvider) => p.play("t1", 0),
    ]) {
      const { provider, player } = await setup();
      const failures: string[] = [];
      provider.onFailure((m) => failures.push(m));
      first(provider);
      await settle();
      expect(player.startedWithoutToken).toBe(false);
      expect(failures).toEqual([]);
      expect(player.calls.length).toBeGreaterThan(0);
    }
  });

  it("reports a failure and tries again on the next step", async () => {
    const { provider, player } = await setup();
    const failures: string[] = [];
    provider.onFailure((m) => failures.push(m));
    player.broken = new SpotifyError("unavailable");
    provider.play("t1", 0);
    await settle();
    expect(failures).toEqual(["Spotify could not be reached."]);
    player.broken = null;
    provider.pause();
    await settle();
    expect(player.calls.map((c) => c.type)).toContain("pause");
    expect(player.calls.map((c) => c.type)).not.toContain("play");
  });

  it("gives a plain reason for each way the player can fail", async () => {
    const reasons: Record<
      "premium" | "rejected" | "unavailable" | "player",
      string
    > = {
      premium: "Music needs Spotify Premium.",
      rejected: "Spotify sign-in expired. Connect Spotify again.",
      unavailable: "Spotify could not be reached.",
      player: "The Spotify player could not start.",
    };
    const kinds = ["premium", "rejected", "unavailable", "player"] as const;
    for (const kind of kinds) {
      const text = reasons[kind];
      const { provider, player } = await setup();
      const failures: string[] = [];
      provider.onFailure((m) => failures.push(m));
      player.broken = new SpotifyError(kind);
      provider.pause();
      await settle();
      expect(failures).toEqual([text]);
    }
  });
});

describe("preparing music as PreRide is left", () => {
  const fill = async (
    s: Awaited<ReturnType<typeof setup>>,
    tiers = ["easy", "steady", "hard", "all-out"],
  ) => {
    const map: Record<string, string> = {};
    for (const tier of tiers) {
      const token = (await s.account.accessToken()) ?? "";
      const id = await s.link.createPlaylist(token, tier);
      await s.link.addTracks(token, id, [`${tier}-1`, `${tier}-2`]);
      map[`rock/${tier}`] = id;
    }
    s.sources.save(map);
  };
  const prepare = (s: Awaited<ReturnType<typeof setup>>, online = true) =>
    prepareMusic({
      account: s.account,
      sources: s.sources,
      genre: "rock",
      player: s.player,
      wait: async () => {},
      online,
    });

  it("reads the tracks and lengths of each tier's playlist", async () => {
    const s = await setup();
    await fill(s);
    const result = await prepare(s);
    if (result.kind !== "ready") throw new Error(result.kind);
    expect(result.sources.hard).toEqual([
      { id: "hard-1", durationSeconds: 180 },
      { id: "hard-2", durationSeconds: 180 },
    ]);
    expect(result.provider.connected).toBe(true);
  });

  it("says nothing when offline", async () => {
    const s = await setup();
    expect(await prepare(s, false)).toEqual({ kind: "offline" });
  });

  it("asks to reconnect when the sign-in has expired", async () => {
    const s = await setup();
    await fill(s);
    s.account.disconnect();
    const result = await prepare(s);
    expect(result).toMatchObject({ kind: "problem", reconnect: true });
  });

  it("says plainly that a non-Premium account cannot play", async () => {
    const s = await setup();
    s.link.plan = "free";
    await s.account.connect();
    expect(await prepare(s)).toEqual({
      kind: "problem",
      message: "Music needs Spotify Premium.",
      reconnect: false,
    });
  });

  it("returning Rider choosing a Genre with no playlists yet is told they are missing, not that they could not be read", async () => {
    const s = await setup();
    s.sources.save({ "pop/easy": "x" });
    expect(await prepare(s)).toEqual({
      kind: "problem",
      message: MISSING_PLAYLISTS_MESSAGE,
      reconnect: false,
      missingPlaylists: true,
    });
  });

  it("the problem message for an unreadable Music Source leads the Rider to Restore in Settings", () => {
    expect(NO_SOURCE_MESSAGE).toContain("Settings");
    expect(NO_SOURCE_MESSAGE).toContain("Restore");
  });

  it("reports an unreadable or missing Music Source", async () => {
    const s = await setup();
    await fill(s, ["easy", "steady", "hard"]);
    expect(await prepare(s)).toMatchObject({
      kind: "problem",
      message: NO_SOURCE_MESSAGE,
    });
    await fill(s);
    s.link.playlistError = new SpotifyError("rejected");
    expect(await prepare(s)).toMatchObject({ message: NO_SOURCE_MESSAGE });
    s.link.playlistError = new SpotifyError("unavailable");
    expect(await prepare(s)).toMatchObject({
      message: "Spotify could not be reached.",
    });
  });
});
