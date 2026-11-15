import { memoryLibraryStore } from "@turbo/core";
import { describe, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { startSettingsSync } from "./settingsSync.js";
import { localStorageTokenStore, saveGenre } from "./spotifyLink.js";

const memoryStore = () => memoryLibraryStore();
const browser = () => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: () => {},
  });
  vi.stubGlobal("window", { addEventListener: () => {} });
};
const authOf = (id: string | null): AuthClient => ({
  user: () => (id ? { id, name: null, email: null } : null),
  token: async () => (id ? "t" : null),
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
});
const signedIn = () => authOf("u1");
const settle = () => new Promise((r) => setTimeout(r, 20));

describe("web settings sync", () => {
  it("sends profile, genre and intervals changes but never the theme", async () => {
    browser();
    const sent: { key: string }[] = [];
    const fetcher: typeof fetch = async (_url, init) => {
      if (init?.method === "PUT") {
        sent.push(JSON.parse(String(init.body)));
        return new Response("{}");
      }
      return new Response(JSON.stringify({ settings: {} }));
    };
    const sync = startSettingsSync({
      store: memoryStore(),
      onApplied: () => {},
      load: async () => signedIn(),
      fetcher,
      enabled: () => true,
    });
    await settle();
    await sync.store.putProfile({
      ftp: 250,
      theme: "dark",
      intervals: { athleteId: "i", apiKey: "k" },
    });
    saveGenre("rock");
    await settle();
    expect(sent.map((c) => c.key).sort()).toEqual([
      "ftp",
      "genre",
      "intervals",
    ]);
  });

  it("pulls an account value onto this browser", async () => {
    browser();
    const store = memoryStore();
    const applied = vi.fn();
    const fetcher: typeof fetch = async () =>
      new Response(
        JSON.stringify({ settings: { ftp: { value: 310, at: 5 } } }),
      );
    startSettingsSync({
      store,
      onApplied: applied,
      load: async () => signedIn(),
      fetcher,
      enabled: () => true,
    });
    await settle();
    expect((await store.getProfile())?.ftp).toBe(310);
    expect(applied).toHaveBeenCalled();
  });

  it("does nothing, and never fails, when signed out or unreachable", async () => {
    browser();
    const calls: unknown[] = [];
    const fetcher: typeof fetch = async (...args) => {
      calls.push(args);
      return new Response("{}");
    };
    const store = memoryStore();
    const out = startSettingsSync({
      store,
      onApplied: () => {},
      load: async () => authOf(null),
      fetcher,
      enabled: () => true,
    });
    await out.store.putProfile({ ftp: 200 });
    const down = startSettingsSync({
      store,
      onApplied: () => {},
      load: async () => {
        throw new Error("clerk down");
      },
      fetcher,
      enabled: () => true,
    });
    await down.store.putProfile({ ftp: 210 });
    await settle();
    expect(calls).toEqual([]);
    expect((await store.getProfile())?.ftp).toBe(210);
  });

  it("sends a Spotify connection made here and takes one made elsewhere", async () => {
    browser();
    const sent: { key: string }[] = [];
    const tokens = {
      accessToken: "a",
      refreshToken: "r",
      expiresAt: 1,
    };
    const fetcher: typeof fetch = async (_url, init) => {
      if (init?.method === "PUT") {
        sent.push(JSON.parse(String(init.body)));
        return new Response("{}");
      }
      return new Response(
        JSON.stringify({
          settings: {
            appleMusicToken: { value: "MUT", at: 5 },
            spotifySources: { value: { "rock/high": "p1" }, at: 5 },
          },
        }),
      );
    };
    startSettingsSync({
      store: memoryStore(),
      onApplied: () => {},
      load: async () => signedIn(),
      fetcher,
      enabled: () => true,
    });
    await settle();
    expect(localStorage.getItem("apple-music-sign-in")).toBe("MUT");
    expect(localStorage.getItem("spotify-music-sources")).toBe(
      JSON.stringify({ "rock/high": "p1" }),
    );
    expect(sent.map((c) => c.key)).not.toContain("appleMusicToken");
    localStorageTokenStore().save(tokens);
    await settle();
    expect(sent.map((c) => c.key)).toContain("spotifyTokens");
  });

  it("a connection that cannot be loaded changes nothing and throws nothing", async () => {
    browser();
    localStorageTokenStore().save({
      accessToken: "old",
      refreshToken: "r",
      expiresAt: 1,
    });
    startSettingsSync({
      store: memoryStore(),
      onApplied: () => {},
      load: async () => signedIn(),
      fetcher: async () => new Response("nope", { status: 500 }),
      enabled: () => true,
    });
    await settle();
    expect(localStorageTokenStore().load()?.accessToken).toBe("old");
  });
});
