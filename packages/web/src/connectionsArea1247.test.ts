import {
  AppleMusicAccount,
  fakeAppleMusicLink,
  fakeSpotifyLink,
  memoryLibraryStore,
  SpotifyAccount,
} from "@turbo/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { rememberAccountId } from "./accountIdentity.js";
import {
  localStorageAppleMusicSourceStore,
  localStorageAppleMusicTokenStore,
} from "./appleMusicLink.js";
import type { AuthClient } from "./auth.js";
import { areaFor } from "./browserOwner.js";
import { localStorageMemory } from "./knownDevices.js";
import { pullConnections, startConnectionSync } from "./settingsSync.js";
import {
  localStorageMusicSourceStore,
  localStorageTokenStore,
} from "./spotifyLink.js";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: () => {},
  });
  vi.stubGlobal("window", { addEventListener: () => {} });
});

const tokensA = { accessToken: "a-at", refreshToken: "a-rt", expiresAt: 9e12 };
const tokensB = { accessToken: "b-at", refreshToken: "b-rt", expiresAt: 9e12 };
const dev = (id: string) => ({ id, name: `dev-${id}`, lastUsed: 1 });

const world = () => {
  rememberAccountId("A");
  areaFor("A");
  const spotifyTokens = localStorageTokenStore();
  const spotifySources = localStorageMusicSourceStore();
  const appleTokens = localStorageAppleMusicTokenStore();
  const appleSources = localStorageAppleMusicSourceStore();
  const memory = localStorageMemory();
  const spotify = new SpotifyAccount(fakeSpotifyLink(), spotifyTokens);
  const apple = new AppleMusicAccount(fakeAppleMusicLink(), appleTokens);
  spotifyTokens.save(tokensA);
  spotifySources.save({ p: "a-list" });
  appleTokens.save("a-user");
  appleSources.save({ p: "a-apple" });
  memory.remember("turbo", dev("a-trainer"));
  memory.remember("strap", dev("a-strap"));
  spotify.refresh();
  const aValues = () =>
    [
      "spotify-sign-in",
      "spotify-music-sources",
      "apple-music-sign-in",
      "apple-music-sources",
      "known-devices",
    ].map((k) => store.get(k));
  return {
    spotifyTokens,
    spotifySources,
    appleTokens,
    appleSources,
    memory,
    spotify,
    apple,
    aValues,
  };
};

describe("1247-S1 Spotify follows the signed-in account", () => {
  it("1247-S1 B reads none of A's Spotify and writes to B's area", () => {
    const w = world();
    const before = w.aValues();
    rememberAccountId("B");
    w.spotify.refresh();
    expect(w.spotifyTokens.load()).toBeNull();
    expect(w.spotifySources.load()).toEqual({});
    expect(w.spotify.connected).toBe(false);
    w.spotifyTokens.save(tokensB);
    w.spotifySources.save({ q: "b-list" });
    expect(store.has("spotify-sign-in@B")).toBe(true);
    expect(store.has("spotify-music-sources@B")).toBe(true);
    expect(w.aValues()).toEqual(before);
  });
});

describe("1247-S2 Apple Music follows the signed-in account", () => {
  it("1247-S2 B reads none of A's Apple Music", () => {
    const w = world();
    const before = w.aValues();
    rememberAccountId("B");
    expect(w.appleTokens.load()).toBeNull();
    expect(w.appleSources.load()).toEqual({});
    expect(w.apple.connected).toBe(false);
    expect(w.aValues()).toEqual(before);
  });
});

describe("1247-S3 remembered devices follow the signed-in account", () => {
  it("1247-S3 B sees none of A's devices and clears only its own", () => {
    const w = world();
    const before = w.aValues();
    store.set("theme", "dark");
    store.set("bluetooth-log", "log");
    rememberAccountId("B");
    expect(w.memory.list("turbo")).toEqual([]);
    expect(w.memory.list("strap")).toEqual([]);
    w.memory.remember("turbo", dev("b-trainer"));
    expect(store.has("known-devices@B")).toBe(true);
    expect(w.memory.list("turbo")).toEqual([dev("b-trainer")]);
    w.memory.clear();
    expect(w.memory.list("turbo")).toEqual([]);
    expect(w.aValues()).toEqual(before);
    expect(store.get("theme")).toBe("dark");
    expect(store.get("bluetooth-log")).toBe("log");
  });
});

describe("1247-S4 A gets everything back", () => {
  it("1247-S4 A reads its own values and B reads its own again", () => {
    const w = world();
    const before = w.aValues();
    rememberAccountId("B");
    w.spotifyTokens.save(tokensB);
    w.spotifySources.save({ q: "b-list" });
    w.appleTokens.save("b-user");
    w.appleSources.save({ q: "b-apple" });
    w.memory.remember("turbo", dev("b-trainer"));
    rememberAccountId("A");
    expect(w.spotifyTokens.load()).toEqual(tokensA);
    expect(w.spotifySources.load()).toEqual({ p: "a-list" });
    expect(w.appleTokens.load()).toBe("a-user");
    expect(w.appleSources.load()).toEqual({ p: "a-apple" });
    expect(w.memory.list("turbo")).toEqual([dev("a-trainer")]);
    expect(w.memory.list("strap")).toEqual([dev("a-strap")]);
    expect(w.aValues()).toEqual(before);
    rememberAccountId("B");
    expect(w.spotifyTokens.load()).toEqual(tokensB);
    expect(w.spotifySources.load()).toEqual({ q: "b-list" });
    expect(w.appleTokens.load()).toBe("b-user");
    expect(w.appleSources.load()).toEqual({ q: "b-apple" });
    expect(w.memory.list("turbo")).toEqual([dev("b-trainer")]);
  });
});

describe("1247-S5 account connections land in the signed-in area", () => {
  it("1247-S5 pulled values and later PUTs use B's area only", async () => {
    const w = world();
    const before = w.aValues();
    rememberAccountId("B");
    const lib = memoryLibraryStore();
    await lib.putProfile({ ftp: 200 });
    const intervals = { athleteId: "i1", apiKey: "k" };
    const settings = [
      ["spotifyTokens", tokensB],
      ["appleMusicToken", "b-user"],
      ["spotifySources", { q: "b-list" }],
      ["appleMusicSources", { q: "b-apple" }],
      ["intervals", intervals],
    ].map(([key, value]) => ({ key, value }));
    const get: typeof fetch = async () =>
      new Response(JSON.stringify({ settings }), { status: 200 });
    expect(await pullConnections(get, lib)).toBe(true);
    expect(w.aValues()).toEqual(before);
    expect(JSON.parse(store.get("spotify-sign-in@B") ?? "null")).toEqual(
      tokensB,
    );
    expect(store.get("apple-music-sign-in@B")).toBe("b-user");
    expect(JSON.parse(store.get("spotify-music-sources@B") ?? "{}")).toEqual({
      q: "b-list",
    });
    expect(JSON.parse(store.get("apple-music-sources@B") ?? "{}")).toEqual({
      q: "b-apple",
    });
    expect((await lib.getProfile())?.intervals).toEqual(intervals);

    const newTokens = { ...tokensB, accessToken: "b-new" };
    let sawPut: (body: unknown) => void = () => {};
    const put = new Promise<unknown>((r) => {
      sawPut = r;
    });
    let applied: () => void = () => {};
    const pulled = new Promise<void>((r) => {
      applied = r;
    });
    const fetcher: typeof fetch = async (_u, init) => {
      if (init?.method === "PUT") {
        sawPut(JSON.parse(String(init.body)));
        return new Response("{}", { status: 200 });
      }
      return new Response(
        JSON.stringify({
          settings: [
            { key: "spotifyTokens", value: { ...tokensB, accessToken: "x" } },
          ],
        }),
        { status: 200 },
      );
    };
    const auth: AuthClient = {
      user: () => ({ id: "B", name: null, email: null }),
      token: async () => "tok",
      signInWithGoogle: async () => {},
      sendEmailCode: async () => {},
      verifyEmailCode: async () => {},
      signOut: async () => {},
    };
    const sync = startConnectionSync({
      store: memoryLibraryStore(),
      onApplied: () => applied(),
      load: async () => auth,
      fetcher,
      enabled: () => true,
    });
    sync.trigger();
    await pulled;
    localStorageTokenStore().save(newTokens);
    expect(await put).toMatchObject({
      key: "spotifyTokens",
      value: newTokens,
    });
    expect(w.aValues()).toEqual(before);
  });
});
