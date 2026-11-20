import { describe, expect, it } from "vitest";
import {
  addMissingPlaylistsLabel,
  addSuggestedPlaylists,
  appCreatedPlaylists,
  ENERGY_TIERS,
  fakeSpotifyLink,
  GENRE_LABELS,
  GENRES,
  memoryMusicSourceStore,
  memoryTokenStore,
  missingSuggestedGenres,
  RECONNECT_MESSAGE,
  removeSuggestedPlaylists,
  SpotifyAccount,
  SpotifyError,
  SUGGESTED_PLAYLIST_COUNT,
  SUGGESTED_TRACKS,
  shouldOfferMissingPlaylists,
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
  it("fails if any genre and intensity pair drops below two hours", () => {
    for (const genre of GENRES) {
      for (const tier of ENERGY_TIERS) {
        const total = SUGGESTED_TRACKS[genre][tier].reduce(
          (sum, t) => sum + t.durationSec,
          0,
        );
        expect(total, `${genre}/${tier}`).toBeGreaterThanOrEqual(7200);
      }
    }
  });

  it("offers Trance and not Country as a Genre", () => {
    expect(GENRES).toContain("trance");
    expect(GENRES).not.toContain("country");
  });

  it("has no song twice within a Trance Energy Tier", () => {
    for (const tier of ENERGY_TIERS) {
      const ids = SUGGESTED_TRACKS.trance[tier].map((t) => t.spotifyId);
      expect(new Set(ids).size, tier).toBe(ids.length);
    }
  });

  it("gives every Trance song a Spotify id and a length", () => {
    for (const tier of ENERGY_TIERS) {
      for (const t of SUGGESTED_TRACKS.trance[tier]) {
        expect(t.spotifyId, tier).toMatch(/^[0-9A-Za-z]{22}$/);
        expect(t.durationSec, tier).toBeGreaterThan(0);
      }
    }
  });

  it("offers Drum and Bass as a Genre with every Energy Tier", () => {
    expect(GENRES).toContain("drum-and-bass");
    expect(GENRE_LABELS["drum-and-bass"]).toBe("Drum and Bass");
    for (const tier of ENERGY_TIERS)
      expect(
        SUGGESTED_TRACKS["drum-and-bass"][tier].length,
        tier,
      ).toBeGreaterThan(0);
  });

  it("has no song twice within a Drum and Bass Energy Tier", () => {
    for (const tier of ENERGY_TIERS) {
      const ids = SUGGESTED_TRACKS["drum-and-bass"][tier].map(
        (t) => t.spotifyId,
      );
      expect(new Set(ids).size, tier).toBe(ids.length);
    }
  });

  it("gives every Drum and Bass song a Spotify id and a length", () => {
    for (const tier of ENERGY_TIERS) {
      for (const t of SUGGESTED_TRACKS["drum-and-bass"][tier]) {
        expect(t.spotifyId, tier).toMatch(/^[0-9A-Za-z]{22}$/);
        expect(t.durationSec, tier).toBeGreaterThan(0);
      }
    }
  });

  it("keeps every Genre and Energy Tier pair at two hours or more", () => {
    for (const genre of GENRES) {
      for (const tier of ENERGY_TIERS) {
        const total = SUGGESTED_TRACKS[genre][tier].reduce(
          (sum, t) => sum + t.durationSec,
          0,
        );
        expect(total, `${genre}/${tier}`).toBeGreaterThanOrEqual(7200);
      }
    }
  });

  it("offers a Rider with the old playlists only the missing Drum and Bass ones", async () => {
    const { account, store } = await setup();
    await addSuggestedPlaylists(account, store);
    const saved = { ...store.load() };
    for (const tier of ENERGY_TIERS) delete saved[`drum-and-bass/${tier}`];
    store.save(saved);
    expect(missingSuggestedGenres(store)).toEqual(["drum-and-bass"]);
  });

  it("offers a Rider with the old playlists only the missing Trance ones", async () => {
    const { account, store } = await setup();
    await addSuggestedPlaylists(account, store);
    const saved = { ...store.load() };
    for (const tier of ENERGY_TIERS) delete saved[`trance/${tier}`];
    store.save(saved);
    expect(missingSuggestedGenres(store)).toEqual(["trance"]);
  });

  it("offers new genres beyond rock, electronic, hip-hop and pop", () => {
    const extra = GENRES.filter(
      (g) => !["rock", "electronic", "hip-hop", "pop"].includes(g),
    );
    expect(extra.length).toBeGreaterThanOrEqual(3);
    for (const genre of extra)
      expect(Object.keys(SUGGESTED_TRACKS[genre])).toEqual([...ENERGY_TIERS]);
  });

  it("creates playlists for the new genres", async () => {
    const { account, store } = await setup();
    await addSuggestedPlaylists(account, store);
    const saved = store.load();
    for (const genre of GENRES)
      for (const tier of ENERGY_TIERS)
        expect(saved[`${genre}/${tier}`], `${genre}/${tier}`).toBeTruthy();
  });

  it("keeps the remembered genre key of the original four unchanged", () => {
    expect(GENRES.slice(0, 4)).toEqual([
      "rock",
      "electronic",
      "hip-hop",
      "pop",
    ]);
  });

  it("lists no song twice within a Genre and Energy Tier", () => {
    for (const genre of GENRES) {
      for (const tier of ENERGY_TIERS) {
        const tracks = SUGGESTED_TRACKS[genre][tier];
        expect(new Set(tracks.map((t) => t.spotifyId)).size).toBe(
          tracks.length,
        );
        expect(
          new Set(tracks.map((t) => `${t.title}|${t.artist}`.toLowerCase()))
            .size,
        ).toBe(tracks.length);
      }
    }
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

  it("creates a private playlist for every Genre and Energy Tier, fills them and records Music Sources", async () => {
    const { account, store, link } = await setup();
    const r = await addSuggestedPlaylists(account, store);
    expect(r).toEqual({ ok: true, created: SUGGESTED_PLAYLIST_COUNT });
    expect(link.playlists.size).toBe(SUGGESTED_PLAYLIST_COUNT);
    expect(Object.keys(store.load())).toHaveLength(SUGGESTED_PLAYLIST_COUNT);
    const id = store.load()["electronic/easy"];
    if (!id) throw new Error("expected a playlist for electronic/easy");
    expect(link.playlists.get(id)?.name).toBe("Turbo · Electronic · Easy");
    expect(link.playlists.get(id)?.tracks).toHaveLength(
      SUGGESTED_TRACKS.electronic.easy.length,
    );
  });

  it("makes no duplicates when chosen again", async () => {
    const { account, store, link } = await setup();
    await addSuggestedPlaylists(account, store);
    const again = new SpotifyAccount(link, memoryTokenStore());
    await again.connect();
    const store2 = memoryMusicSourceStore();
    const r = await addSuggestedPlaylists(again, store2);
    expect(r).toEqual({ ok: true, created: 0 });
    expect(link.playlists.size).toBe(SUGGESTED_PLAYLIST_COUNT);
    expect(Object.keys(store2.load())).toHaveLength(SUGGESTED_PLAYLIST_COUNT);
    for (const p of link.playlists.values())
      expect(new Set(p.tracks).size).toBe(p.tracks.length);
  });

  it("an existing Rider's playlists gain the missing songs without duplicates", async () => {
    const { account, store, link } = await setup();
    await addSuggestedPlaylists(account, store);
    const id = store.load()["rock/hard"];
    if (!id) throw new Error("expected a playlist for rock/hard");
    const playlist = link.playlists.get(id);
    if (!playlist) throw new Error("expected playlist in the fake");
    const full = [...playlist.tracks];
    playlist.tracks.splice(15);
    const again = new SpotifyAccount(link, memoryTokenStore());
    await again.connect();
    const r = await addSuggestedPlaylists(again, memoryMusicSourceStore());
    expect(r).toEqual({ ok: true, created: 0 });
    expect(link.playlists.get(id)?.tracks.slice().sort()).toEqual(
      full.slice().sort(),
    );
    expect(new Set(link.playlists.get(id)?.tracks).size).toBe(full.length);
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
    expect(link.playlists.size).toBe(SUGGESTED_PLAYLIST_COUNT);
    expect(Object.keys(store.load())).toHaveLength(SUGGESTED_PLAYLIST_COUNT);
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

describe("removing suggested playlists", () => {
  it("unfollows what the app created, forgets it, and keeps the Rider's own", async () => {
    const { link, account, store } = await setup();
    await addSuggestedPlaylists(account, store);
    link.playlists.set("mine", { name: "Mine", tracks: ["t"] });
    store.save({
      ...store.load(),
      "rock/easy": "mine",
      "replaced/rock/easy": "Mine",
    });
    expect(appCreatedPlaylists(store)).toHaveLength(
      SUGGESTED_PLAYLIST_COUNT - 1,
    );
    const result = await removeSuggestedPlaylists(account, store);
    expect(result).toEqual({ ok: true, removed: SUGGESTED_PLAYLIST_COUNT - 1 });
    expect(link.playlists.size).toBe(2);
    expect(store.load()).toEqual({
      "rock/easy": "mine",
      "replaced/rock/easy": "Mine",
    });
  });

  it("counts partial failures and keeps only playlists still in Spotify", async () => {
    const { link, account, store } = await setup();
    await addSuggestedPlaylists(account, store);
    link.failUnfollow.add(store.load()["rock/easy"] ?? "");
    const result = await removeSuggestedPlaylists(account, store);
    expect(result).toMatchObject({
      ok: false,
      removed: SUGGESTED_PLAYLIST_COUNT - 1,
      reconnect: false,
    });
    expect(Object.keys(store.load())).toEqual(["rock/easy"]);
  });

  it("tells the Rider to reconnect when Spotify rejects the sign-in", async () => {
    const { link, account, store } = await setup();
    await addSuggestedPlaylists(account, store);
    link.playlistError = new SpotifyError("rejected");
    const result = await removeSuggestedPlaylists(account, store);
    expect(result).toMatchObject({ ok: false, removed: 0, reconnect: true });
    expect(Object.keys(store.load())).toHaveLength(SUGGESTED_PLAYLIST_COUNT);
  });

  it("a returning Rider with the original playlists is offered only the missing Genres and nothing is duplicated", async () => {
    const { account, store, link } = await setup();
    await addSuggestedPlaylists(account, store);
    const original = { ...store.load() };
    const kept = Object.fromEntries(
      Object.entries(original).filter(([k]) =>
        ["rock", "electronic", "hip-hop", "pop"].includes(
          k.split("/")[0] ?? "",
        ),
      ),
    );
    store.save(kept);
    for (const [key, id] of Object.entries(original))
      if (!(key in kept)) link.playlists.delete(id);
    const before = link.playlists.size;
    expect(shouldOfferMissingPlaylists(account, store)).toBe(true);
    expect(missingSuggestedGenres(store)).toEqual(
      GENRES.filter(
        (g) => !["rock", "electronic", "hip-hop", "pop"].includes(g),
      ),
    );
    expect(addMissingPlaylistsLabel(store)).toBe(
      `Add playlists for ${GENRES.length - 4} new genres`,
    );
    const r = await addSuggestedPlaylists(account, store);
    expect(r).toEqual({ ok: true, created: (GENRES.length - 4) * 4 });
    expect(link.playlists.size).toBe(before + (GENRES.length - 4) * 4);
    for (const [key, id] of Object.entries(kept))
      expect(store.load()[key]).toBe(id);
    expect(shouldOfferMissingPlaylists(account, store)).toBe(false);
  });

  it("does not offer missing playlists to a new Rider with none or a Rider with all", async () => {
    const { account, store } = await setup();
    expect(shouldOfferMissingPlaylists(account, store)).toBe(false);
    await addSuggestedPlaylists(account, store);
    expect(shouldOfferMissingPlaylists(account, store)).toBe(false);
  });
});
