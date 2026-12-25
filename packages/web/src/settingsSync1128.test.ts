import "fake-indexeddb/auto";
import { memoryLibraryStore } from "@turbo/core";
import {
  handleSettingRecords,
  type SettingRecordRow,
} from "server/api/_lib/settingRecords.js";
import { expect, it, vi } from "vitest";

const mod = await import("./settingsSync.js");

const mem = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

const account = () => {
  const rows = new Map<string, SettingRecordRow>();
  const fetcher: typeof fetch = async (_url, init) => {
    const reply = await handleSettingRecords(
      {
        method: init?.method ?? "GET",
        authorization: "Bearer tok",
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
        now: 1_800_000_000_000,
      },
      {
        auth: { verify: async () => ({ userId: "u1" }) },
        db: {
          list: async () => [...rows.values()],
          put: async (_u, r) => void rows.set(r.key, r),
          putAll: async (_u, api) => void api.map((r) => rows.set(r.key, r)),
        },
        crypto: {
          currentVersion: 1,
          versionOf: () => 1,
          encrypt: (s: string) => s,
          decrypt: (s: string) => s,
        },
      },
    );
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  };
  return fetcher;
};

const put = (f: typeof fetch, key: string, value: unknown, at: number) =>
  f("/api/records-settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, value, at }),
  });

it("1128-S1 old Settings sync state is removed and device-only Settings are kept", () => {
  const s = mem();
  for (const k of [
    "records:settings",
    "records-outbox:settings.outbox",
    "records-confirmed:settings",
    "turbo-theme",
  ])
    s.setItem(k, "x");
  mod.clearSettingsSyncState?.(s);
  expect([...s.m.keys()]).toEqual(["turbo-theme"]);
});

it("1128-S2 a connection made on one device shows on a second device, and a disconnect too", async () => {
  const f = account();
  const tokens = { accessToken: "a", refreshToken: "r", expiresAt: 9 };
  await put(f, "spotifyTokens", tokens, 1);
  const lib = memoryLibraryStore();
  const device = mem();
  vi.stubGlobal("localStorage", device);
  await mod.pullConnections?.(f, lib);
  const shown = () =>
    device.m.get("spotify-sign-in")?.includes('"accessToken":"a"') ?? false;
  expect(shown()).toBe(true);
  await put(f, "spotifyTokens", null, 2);
  await mod.pullConnections?.(f, lib);
  expect(shown()).toBe(false);
  vi.unstubAllGlobals();
});

it("1128-S2 an intervals.icu connection is read from the account", async () => {
  const f = account();
  const lib = memoryLibraryStore();
  await lib.putProfile({ ftp: 200 });
  await put(f, "intervals", { athleteId: "i1", apiKey: "k" }, 1);
  await mod.pullConnections?.(f, lib);
  expect((await lib.getProfile())?.intervals).toEqual({
    athleteId: "i1",
    apiKey: "k",
  });
  await put(f, "intervals", null, 2);
  await mod.pullConnections?.(f, lib);
  expect((await lib.getProfile())?.intervals).toBeUndefined();
});
