import { describe, expect, it } from "vitest";
import {
  addSuggestedPlaylists,
  describeMusicSource,
  fakeSpotifyLink,
  INVALID_LINK_MESSAGE,
  memoryMusicSourceStore,
  memoryTokenStore,
  NOT_OWNED_MESSAGE,
  parsePlaylistLink,
  replaceMusicSource,
  resetMusicSource,
  restoreMusicSource,
  SpotifyAccount,
  unreadableMusicSources,
} from "./index.js";

async function setup() {
  const link = fakeSpotifyLink();
  const account = new SpotifyAccount(link, memoryTokenStore());
  await account.connect();
  const store = memoryMusicSourceStore();
  await addSuggestedPlaylists(account, store);
  link.playlists.set("mine123", { name: "My rides", tracks: ["t1", "t2"] });
  return { link, account, store };
}

describe("Music Source in Settings", () => {
  it("reads playlist links and URIs", () => {
    expect(
      parsePlaylistLink("https://open.spotify.com/playlist/abc123?si=x"),
    ).toBe("abc123");
    expect(parsePlaylistLink("spotify:playlist:abc123")).toBe("abc123");
    expect(parsePlaylistLink("https://example.com/playlist/abc")).toBeNull();
  });

  it("replaces a Music Source with an owned playlist and marks it", async () => {
    const { account, store } = await setup();
    const before = store.load()["rock/hard"];
    expect(describeMusicSource(store, "rock", "hard").replaced).toBe(false);
    const r = await replaceMusicSource(
      account,
      store,
      "rock",
      "hard",
      "https://open.spotify.com/playlist/mine123",
    );
    expect(r).toEqual({ ok: true });
    expect(store.load()["rock/hard"]).toBe("mine123");
    expect(store.load()["rock/hard"]).not.toBe(before);
    expect(describeMusicSource(store, "rock", "hard")).toEqual({
      set: true,
      replaced: true,
      name: "My rides",
    });
  });

  it("rejects an invalid link and a playlist the Rider does not own", async () => {
    const { account, store } = await setup();
    const before = store.load();
    const bad = await replaceMusicSource(account, store, "rock", "hard", "hi");
    expect(bad).toEqual({ ok: false, message: INVALID_LINK_MESSAGE });
    const other = await replaceMusicSource(
      account,
      store,
      "rock",
      "hard",
      "spotify:playlist:theirs",
    );
    expect(other).toEqual({ ok: false, message: NOT_OWNED_MESSAGE });
    expect(store.load()).toEqual(before);
  });

  it("resets to the suggested playlist", async () => {
    const { account, store } = await setup();
    const before = store.load()["rock/hard"];
    await replaceMusicSource(
      account,
      store,
      "rock",
      "hard",
      "spotify:playlist:mine123",
    );
    expect(await resetMusicSource(account, store, "rock", "hard")).toEqual({
      ok: true,
    });
    expect(store.load()["rock/hard"]).toBe(before);
    expect(describeMusicSource(store, "rock", "hard").replaced).toBe(false);
  });
});

describe("Music Source repair in Settings", () => {
  it("lists a deleted or emptied Music Source as needing repair and Restore fixes only it", async () => {
    const { link, account, store } = await setup();
    const gone = store.load()["rock/hard"] ?? "";
    const empty = store.load()["pop/easy"] ?? "";
    const other = store.load()["rock/easy"] ?? "";
    link.playlists.delete(gone);
    const emptied = link.playlists.get(empty);
    if (emptied) emptied.tracks = [];
    expect(await unreadableMusicSources(account, store)).toEqual(
      new Set(["rock/hard", "pop/easy"]),
    );
    const r = await restoreMusicSource(account, store, "rock", "hard");
    expect(r.ok).toBe(true);
    expect(await unreadableMusicSources(account, store)).toEqual(
      new Set(["pop/easy"]),
    );
    expect(store.load()["rock/easy"]).toBe(other);
    expect(store.load()["pop/easy"]).toBe(empty);
  });

  it("Restore on an emptied playlist refills it without creating a duplicate", async () => {
    const { link, account, store } = await setup();
    const id = store.load()["pop/easy"] ?? "";
    const emptied = link.playlists.get(id);
    if (emptied) emptied.tracks = [];
    const count = link.playlists.size;
    await restoreMusicSource(account, store, "pop", "easy");
    expect(link.playlists.size).toBe(count);
    expect(store.load()["pop/easy"]).toBe(id);
    expect(link.playlists.get(id)?.tracks.length).toBeGreaterThan(0);
  });

  it("a replaced playlist that was deleted needs repair and Restore returns to the suggested playlist", async () => {
    const { link, account, store } = await setup();
    link.playlists.set("mine123", { name: "My rides", tracks: ["t1"] });
    await replaceMusicSource(
      account,
      store,
      "rock",
      "hard",
      "spotify:playlist:mine123",
    );
    link.playlists.delete("mine123");
    expect(
      (await unreadableMusicSources(account, store)).has("rock/hard"),
    ).toBe(true);
    await restoreMusicSource(account, store, "rock", "hard");
    expect(describeMusicSource(store, "rock", "hard").replaced).toBe(false);
    expect((await unreadableMusicSources(account, store)).size).toBe(0);
  });
});
