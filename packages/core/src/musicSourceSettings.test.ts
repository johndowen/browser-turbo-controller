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
  SpotifyAccount,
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
