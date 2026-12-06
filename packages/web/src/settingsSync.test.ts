import { memoryLibraryStore } from "@turbo/core";
import { describe, expect, it, vi } from "vitest";
import {
  handleSettingRecords,
  type SettingRecordRow,
  type SettingRecordsDb,
} from "../../../api/_lib/settingRecords.js";
import { tokenCrypto } from "../../../api/_lib/tokenCrypto.js";
import type { AuthClient } from "./auth.js";
import { startSettingsSync } from "./settingsSync.js";
import {
  loadGenre,
  localStorageTokenStore,
  saveGenre,
  storedGenre,
} from "./spotifyLink.js";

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
      return new Response(JSON.stringify({ settings: [] }));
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
        JSON.stringify({ settings: [{ key: "ftp", value: 310, at: 5 }] }),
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

  it("shows no Genre chosen and no error for a saved Genre of Country", () => {
    browser();
    localStorage.setItem("music-genre", JSON.stringify("country"));
    expect(loadGenre()).toBe("off");
    expect(storedGenre()).toBeUndefined();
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
          settings: [
            { key: "appleMusicToken", value: "MUT", at: 5 },
            { key: "spotifySources", value: { "rock/high": "p1" }, at: 5 },
          ],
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

describe("two browsers on one account, against a server that encrypts secrets", () => {
  const crypto = tokenCrypto(`1:${Buffer.alloc(32, 7).toString("base64")}`);
  const tokens = { accessToken: "a", refreshToken: "r", expiresAt: 1 };
  const sources = { "rock/high": "p1" };
  const serverFetch = () => {
    const rows = new Map<string, SettingRecordRow>();
    const db: SettingRecordsDb = {
      list: async () => [...rows.values()],
      put: async (_u, row) => void rows.set(row.key, row),
    };
    const fetcher: typeof fetch = async (_url, init) => {
      const { status, body } = await handleSettingRecords(
        {
          method: init?.method ?? "GET",
          authorization: "Bearer a",
          body: init?.body ? JSON.parse(String(init.body)) : null,
          now: Date.now(),
        },
        { auth: { verify: async () => ({ userId: "u1" }) }, db, crypto },
      );
      return new Response(JSON.stringify(body), { status });
    };
    return { rows, fetcher };
  };
  const open = (data: Map<string, string>) => {
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    });
    vi.stubGlobal("document", {
      visibilityState: "visible",
      addEventListener: () => {},
    });
    vi.stubGlobal("window", { addEventListener: () => {} });
  };
  const launch = async (
    data: Map<string, string>,
    fetcher: typeof fetch,
    store = memoryStore(),
  ) => {
    open(data);
    startSettingsSync({
      store,
      onApplied: () => {},
      load: async () => signedIn(),
      fetcher,
      enabled: () => true,
    });
    await settle();
  };

  it("a second device signing in gets Spotify and its Music Sources", async () => {
    const { rows, fetcher } = serverFetch();
    const laptop = new Map<string, string>();
    await launch(laptop, fetcher);
    laptop.set("spotify-sign-in", JSON.stringify(tokens));
    laptop.set("spotify-music-sources", JSON.stringify(sources));
    await launch(laptop, fetcher);
    expect(String(rows.get("spotifyTokens")?.value)).not.toContain(
      "refreshToken",
    );
    const phone = new Map<string, string>();
    await launch(phone, fetcher);
    expect(JSON.parse(phone.get("spotify-sign-in") ?? "null")).toEqual(tokens);
    expect(JSON.parse(phone.get("spotify-music-sources") ?? "null")).toEqual(
      sources,
    );
  });

  it("a connection made after both are signed in arrives on the next load, and a disconnect too", async () => {
    const { fetcher } = serverFetch();
    const laptop = new Map<string, string>();
    const phone = new Map<string, string>();
    await launch(laptop, fetcher);
    await launch(phone, fetcher);
    laptop.set("spotify-sign-in", JSON.stringify(tokens));
    await launch(laptop, fetcher);
    await launch(phone, fetcher);
    expect(JSON.parse(phone.get("spotify-sign-in") ?? "null")).toEqual(tokens);
    laptop.delete("spotify-sign-in");
    await launch(laptop, fetcher);
    await launch(phone, fetcher);
    expect(phone.has("spotify-sign-in")).toBe(false);
  });

  it("a new device with nothing set up leaves the connection alone", async () => {
    const { fetcher } = serverFetch();
    const laptop = new Map<string, string>();
    await launch(laptop, fetcher);
    laptop.set("spotify-sign-in", JSON.stringify(tokens));
    await launch(laptop, fetcher);
    const phone = new Map<string, string>();
    await launch(phone, fetcher);
    await launch(phone, fetcher);
    await launch(laptop, fetcher);
    expect(JSON.parse(laptop.get("spotify-sign-in") ?? "null")).toEqual(tokens);
  });
});
