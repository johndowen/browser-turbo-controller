import { memoryLibraryStore } from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { startSettingsSync } from "./settingsSync.js";

beforeEach(() => {
  vi.stubGlobal("localStorage", {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: () => {},
  });
  vi.stubGlobal("window", { addEventListener: () => {} });
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const auth: AuthClient = {
  user: () => ({ id: "u1", name: null, email: null }),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status });

const recordsApi = () => {
  const rows = new Map<string, Record<string, unknown>>();
  const state = { offline: false };
  const fetcher: typeof fetch = async (url, init) => {
    if (state.offline) throw new Error("offline");
    const u = new URL(String(url), "http://x");
    if (u.pathname !== "/api/records-settings") return json({}, 404);
    if (init?.method === "PUT") {
      const s = JSON.parse(String(init.body));
      rows.set(s.key, s);
      return json({ ok: true });
    }
    return json({ settings: [...rows.values()] });
  };
  return { fetcher, rows, state };
};

const stored = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

const instance = (
  api: ReturnType<typeof recordsApi>,
  clock: { at: number },
  storage = stored(),
) => {
  const raw = memoryLibraryStore();
  const sync = startSettingsSync({
    store: raw,
    storage,
    load: async () => auth,
    fetcher: api.fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
    now: () => clock.at,
  });
  return { raw, storage, sync };
};

const settle = () => vi.advanceTimersByTimeAsync(5000);
const ftp = async (i: { raw: { getProfile(): Promise<unknown> } }) =>
  ((await i.raw.getProfile()) as { ftp?: number | null } | null)?.ftp;

it("799-S1 a Setting changed on one instance reaches the other", async () => {
  const api = recordsApi();
  const a = instance(api, { at: 100 });
  const b = instance(api, { at: 100 });
  await settle();
  await a.sync.store.putProfile({ ftp: 250 });
  await settle();
  b.sync.trigger();
  await settle();
  expect(await ftp(b)).toBe(250);
});

it("799-S2 the later change wins on both and nobody is asked", async () => {
  const api = recordsApi();
  const clockA = { at: 100 };
  const clockB = { at: 100 };
  const a = instance(api, clockA);
  const b = instance(api, clockB);
  await settle();
  await a.sync.store.putProfile({ ftp: 250 });
  await settle();
  b.sync.trigger();
  await settle();
  clockA.at = 200;
  clockB.at = 300;
  await a.sync.store.putProfile({ ftp: 260 });
  await b.sync.store.putProfile({ ftp: 270 });
  await settle();
  a.sync.trigger();
  await settle();
  b.sync.trigger();
  await settle();
  expect(await ftp(a)).toBe(270);
  expect(await ftp(b)).toBe(270);
});

it("799-S3 a Setting changed offline arrives later and device-only Settings stay put", async () => {
  const api = recordsApi();
  const a = instance(api, { at: 100 });
  const b = instance(api, { at: 100 });
  await settle();
  api.state.offline = true;
  await a.sync.store.putProfile({ ftp: 280, theme: "dark" });
  await settle();
  api.state.offline = false;
  a.sync.trigger();
  await settle();
  b.sync.trigger();
  await settle();
  expect(await ftp(b)).toBe(280);
  expect(
    ((await b.raw.getProfile()) as { theme?: string } | null)?.theme,
  ).toBeUndefined();
  expect([...api.rows.keys()]).toEqual(["ftp"]);
});

it("799-S4 a wiped device gets the Rider's Settings from the account", async () => {
  const api = recordsApi();
  const a = instance(api, { at: 100 });
  await settle();
  await a.sync.store.putProfile({ ftp: 240, riderWeight: 70 });
  await settle();
  const wiped = instance(api, { at: 100 });
  await settle();
  const profile = (await wiped.raw.getProfile()) as {
    ftp?: number;
    riderWeight?: number;
  } | null;
  expect([profile?.ftp, profile?.riderWeight]).toEqual([240, 70]);
});
