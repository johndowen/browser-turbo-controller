import { readFileSync } from "node:fs";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import type { Profile } from "@turbo/core";
import { memoryLibraryStore } from "@turbo/core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  handleSettingRecords,
  type SettingRecordRow,
} from "server/api/_lib/settingRecords.js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fetchAccountSettings, SETTINGS_KEY } from "./accountSettings.js";

const mod = await import("./profileCopy.js").catch(() => undefined);

beforeEach(() => onlineManager.setOnline(true));
afterEach(() => {
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

const NOW = 1_800_000_000_000;
const KEY = mod?.PROFILE_COPIED_KEY ?? "missing";

const storage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

const account = (
  rows: SettingRecordRow[],
  refuse?: (method: string, body: { key?: string } | undefined) => boolean,
) => {
  const store = new Map(rows.map((r) => [r.key, r]));
  const calls: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push(`${method} ${new URL(String(url), "http://x").pathname}`);
    if (refuse?.(method, body)) return new Response("{}", { status: 503 });
    const reply = await handleSettingRecords(
      {
        method,
        authorization: new Headers(init?.headers).get("Authorization") ?? "",
        body,
        now: NOW,
      },
      {
        auth: {
          verify: async (t: string) => (t === "tok" ? { userId: "u1" } : null),
        },
        db: {
          list: async () => [...store.values()],
          put: async (_u, r) => void store.set(r.key, r),
          putAll: async (_u, api) => void api.map((r) => store.set(r.key, r)),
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
  return { fetcher, calls };
};

const full: Profile = {
  ftp: 250,
  wPrime: 18000,
  riderWeight: 72,
  thresholdHeartRate: 168,
  birthYear: 1980,
  compareWith: "men",
  startingForm: { fitness: 40, fatigue: 35, asOf: "2026-12-01" },
};
const held = (): SettingRecordRow[] => [
  { key: "ftp", value: "280", at: 1_700_000_000_000 },
  { key: "riderWeight", value: "70", at: 1_700_000_000_000 },
];
const expected = {
  ftp: 280,
  riderWeight: 70,
  wPrime: 18000,
  thresholdHeartRate: 168,
  birthYear: 1980,
  compareWith: "men",
  startingForm: { fitness: 40, fatigue: 35, asOf: "2026-12-01" },
};
const restored = () => {
  const client = new QueryClient();
  client.setQueryData(SETTINGS_KEY, {});
  client.setQueryData(["calendar"], []);
  return client;
};

it("1737-S1 copies only what the account lacks and marks it done", async () => {
  const api = account(held());
  const client = restored();
  const store = storage();
  const n = await mod?.copyDeviceProfileOnce({
    client,
    fetcher: api.fetcher,
    token: "tok",
    profile: full,
    storage: store,
    key: KEY,
    now: () => NOW,
  });
  expect(n).toBe(5);
  expect(await fetchAccountSettings(api.fetcher, "tok")).toEqual(expected);
  expect(client.getQueryData(SETTINGS_KEY)).toEqual(expected);
  expect(client.getQueryState(["calendar"])?.isInvalidated).toBe(true);
  expect(store.getItem(KEY)).toBe("1");
});

it("1737-S2 runs once: the second start sends nothing and skips the fetcher", async () => {
  const api = account(held());
  const store = storage();
  const args = {
    client: restored(),
    fetcher: api.fetcher,
    token: "tok",
    storage: store,
    key: KEY,
    now: () => NOW,
  };
  const first = await mod?.copyDeviceProfileOnce({ ...args, profile: full });
  const before = api.calls.length;
  const second = await mod?.copyDeviceProfileOnce({
    ...args,
    profile: { ...full, ftp: 300 },
  });
  expect(first).toBe(5);
  expect(second).toBe(0);
  expect(api.calls.length).toBe(before);
  const settings = await fetchAccountSettings(api.fetcher, "tok");
  expect(settings.ftp).toBe(280);
});

it("1737-S3 a refused send leaves the key unset and the next start sends what is missing", async () => {
  const profile: Profile = { ftp: 250, riderWeight: 72 };
  expect(mod?.deviceProfileSettings(profile)).toEqual([
    { key: "ftp", value: 250 },
    { key: "riderWeight", value: 72 },
  ]);
  let failing = true;
  const api = account(
    [],
    (m, b) => failing && m === "PUT" && b?.key === "riderWeight",
  );
  const store = storage();
  const args = {
    client: new QueryClient(),
    fetcher: api.fetcher,
    token: "tok",
    profile,
    storage: store,
    key: KEY,
    now: () => NOW,
  };
  const failed = await mod?.copyDeviceProfileOnce(args).then(
    () => undefined,
    (e: Error) => e,
  );
  expect(failed?.message).toBe("Could not save the setting.");
  expect(await fetchAccountSettings(api.fetcher, "tok")).toEqual({ ftp: 250 });
  expect(store.getItem(KEY)).toBeNull();
  failing = false;
  const second = await mod?.copyDeviceProfileOnce({
    ...args,
    client: new QueryClient(),
  });
  expect(second).toBe(1);
  expect(await fetchAccountSettings(api.fetcher, "tok")).toEqual({
    ftp: 250,
    riderWeight: 72,
  });
  expect(store.getItem(KEY)).toBe("1");
});

it("1737-S4 App.tsx and docs/storage.md name the copy", () => {
  const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
  const docs = readFileSync(
    new URL("../../../docs/storage.md", import.meta.url),
    "utf8",
  );
  expect(app).toContain("useCopyDeviceProfile(planToken)");
  expect(app).toContain("copyProfile.mutate(store)");
  expect(docs).toContain("`turbo.profileCopied`");
});

it("1737-S5 a device without a value sends nothing and is marked done", async () => {
  const api = account([]);
  const store = storage();
  const n = await mod?.copyDeviceProfileOnce({
    client: new QueryClient(),
    fetcher: api.fetcher,
    token: "tok",
    profile: { ftp: null },
    storage: store,
    key: KEY,
    now: () => NOW,
  });
  expect(n).toBe(0);
  expect(api.calls.filter((c) => c.startsWith("PUT"))).toEqual([]);
  expect(store.getItem(KEY)).toBe("1");
});

let run:
  | ((s: ReturnType<typeof memoryLibraryStore>) => Promise<number>)
  | undefined;
const Probe = () => {
  run = mod?.useCopyDeviceProfile(async () => "tok").mutateAsync;
  return null;
};

it("2009-S3 the copy reads the store, sends the stored values and leaves them in place", async () => {
  const api = account([]);
  vi.stubGlobal("fetch", api.fetcher);
  vi.stubGlobal("localStorage", storage());
  const store = memoryLibraryStore();
  const stored: Profile = { ftp: 250, riderWeight: 72, welcomed: true };
  await store.putProfile(stored);
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(Probe),
    ),
  );
  expect(await run?.(store)).toBe(2);
  expect(await fetchAccountSettings(api.fetcher, "tok")).toEqual({
    ftp: 250,
    riderWeight: 72,
  });
  expect(await store.getProfile()).toEqual(stored);
});
