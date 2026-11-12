import { describe, expect, it } from "vitest";
import {
  addSuggestedPlaylists,
  fakeSpotifyLink,
  memoryMusicSourceStore,
  memoryTokenStore,
  RECONNECT_MESSAGE,
  SpotifyAccount,
  SpotifyError,
  SUGGESTED_PLAYLIST_COUNT,
  SUGGESTED_TRACKS,
  shouldOfferSuggestedPlaylists,
} from "./index.js";

async function setup() {
  const link = fakeSpotifyLink();
  const account = new SpotifyAccount(link, memoryTokenStore());
  await account.connect();
  const store = memoryMusicSourceStore();
  return { link, account, store };
}

describe("suggested playlists", () => {
  it("ships tracks for every Genre and Energy Tier", () => {
    const n = Object.values(SUGGESTED_TRACKS)
      .flatMap((g) => Object.values(g))
      .reduce((sum, t) => sum + t.length, 0);
    expect(n).toBe(239);
  });

  it("offers only when connected with no Music Sources", async () => {
    const { account, store } = await setup();
    expect(shouldOfferSuggestedPlaylists(account, store)).toBe(true);
    store.save({ "rock/easy": "x" });
    expect(shouldOfferSuggestedPlaylists(account, store)).toBe(false);
    const off = new SpotifyAccount(fakeSpotifyLink(), memoryTokenStore());
    expect(shouldOfferSuggestedPlaylists(off, memoryMusicSourceStore())).toBe(
      false,
    );
  });

  it("creates sixteen private playlists, fills them and records Music Sources", async () => {
    const { account, store, link } = await setup();
    const r = await addSuggestedPlaylists(account, store);
    expect(r).toEqual({ ok: true, created: SUGGESTED_PLAYLIST_COUNT });
    expect(link.playlists.size).toBe(16);
    expect(Object.keys(store.load())).toHaveLength(16);
    const id = store.load()["electronic/easy"] as string;
    expect(link.playlists.get(id)?.name).toBe("Turbo · Electronic · Easy");
    expect(link.playlists.get(id)?.tracks).toHaveLength(14);
  });

  it("makes no duplicates when chosen again", async () => {
    const { account, store, link } = await setup();
    await addSuggestedPlaylists(account, store);
    // as if the Rider's record was lost: the playlists in Spotify are reused
    const again = new (await import("./index.js")).SpotifyAccount(
      link,
      memoryTokenStore(),
    );
    await again.connect();
    const store2 = memoryMusicSourceStore();
    const r = await addSuggestedPlaylists(again, store2);
    expect(r).toEqual({ ok: true, created: 0 });
    expect(link.playlists.size).toBe(16);
    expect(Object.keys(store2.load())).toHaveLength(16);
    for (const p of link.playlists.values())
      expect(new Set(p.tracks).size).toBe(p.tracks.length);
  });

  it("tells the Rider plainly on failure and retrying completes the set", async () => {
    const { account, store, link } = await setup();
    link.failAddTracksAfter = 5;
    const failed = await addSuggestedPlaylists(account, store);
    expect(failed).toEqual({
      ok: false,
      reconnect: false,
      message: "Spotify could not be reached.",
    });
    expect(Object.keys(store.load())).toHaveLength(5);
    link.failAddTracksAfter = null;
    const retry = await addSuggestedPlaylists(account, store);
    expect(retry.ok).toBe(true);
    expect(link.playlists.size).toBe(16);
    expect(Object.keys(store.load())).toHaveLength(16);
    for (const p of link.playlists.values())
      expect(new Set(p.tracks).size).toBe(p.tracks.length);
  });

  it("reports a refusal and asks to reconnect when Spotify rejects the sign-in", async () => {
    const { account, store, link } = await setup();
    link.playlistError = new SpotifyError("rejected");
    const r = await addSuggestedPlaylists(account, store);
    expect(r).toMatchObject({ ok: false, reconnect: true });
  });

  it("asks a Rider connected before playlists existed to reconnect, creating nothing", async () => {
    const link = fakeSpotifyLink();
    link.grantedScope = "streaming";
    const account = new SpotifyAccount(link, memoryTokenStore());
    await account.connect();
    const store = memoryMusicSourceStore();
    const r = await addSuggestedPlaylists(account, store);
    expect(r).toEqual({
      ok: false,
      reconnect: true,
      message: RECONNECT_MESSAGE,
    });
    expect(link.playlists.size).toBe(0);
  });
});
