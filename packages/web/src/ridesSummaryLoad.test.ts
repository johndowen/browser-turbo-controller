import {
  listRides,
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideFileStore,
  type RideUpload,
  simulatedTurbo,
} from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { startRidesSync } from "./ridesSync.js";

beforeEach(() => {
  const data = new Map<string, string>();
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

const finish = (store: RideFileStore, id: string, startedAt: number) => {
  let now = startedAt;
  const turbo = simulatedTurbo();
  const r = Ride.start({
    name: `Name ${id}`,
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: store.file(id),
  });
  if (!r.ok) throw new Error(r.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    r.ride.tick();
  }
  r.ride.finish();
};

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status });

const recordsApi = () => {
  const rows = new Map<string, RideUpload & { version: number }>();
  const downloads: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const u = new URL(String(url), "http://x");
    const id = u.searchParams.get("id");
    if (init?.method === "PUT") {
      const ride: RideUpload = JSON.parse(String(init.body));
      rows.set(ride.id, { ...ride, version: 1 });
      return json({ ok: true, version: 1 });
    }
    if (id === null)
      return json({
        rides: [...rows.values()].map(({ lines: _l, ...info }) => info),
      });
    const row = rows.get(id);
    if (!row) return json({}, 404);
    downloads.push(id);
    return json({ lines: row.lines });
  };
  return { fetcher, rows, downloads };
};

const instance = (api: ReturnType<typeof recordsApi>) => {
  const store = memoryRideFileStore();
  const sync = startRidesSync({
    store,
    device: memoryDeviceStore<RideUpload>(),
    load: async () => auth,
    fetcher: api.fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  return { store, sync };
};

const accountWithRides = async () => {
  const api = recordsApi();
  const first = instance(api);
  await vi.advanceTimersByTimeAsync(2000);
  finish(first.store, "ride-a", 1_700_000_000_000);
  finish(first.store, "ride-b", 1_700_100_000_000);
  first.sync.trigger();
  await vi.advanceTimersByTimeAsync(4000);
  expect([...api.rows.keys()].sort()).toEqual(["ride-a", "ride-b"]);
  const second = instance(api);
  await vi.advanceTimersByTimeAsync(4000);
  second.sync.trigger();
  await vi.advanceTimersByTimeAsync(4000);
  return { api, first, second };
};

it("1036-S1 the Calendar shows every Ride card from summaries and downloads no Ride file", async () => {
  const { api, second } = await accountWithRides();
  const shown = await listRides(second.sync.rides);
  expect(shown.map((r) => r.name).sort()).toEqual([
    "Name ride-a",
    "Name ride-b",
  ]);
  for (const r of shown) {
    expect(r.durationSeconds).toBeGreaterThan(0);
    expect(r.powerGraph.length).toBeGreaterThan(0);
  }
  expect(api.downloads).toEqual([]);
});

it("1036-S2 Ride History and Fitness list every Ride and count its Load from summaries without a download", async () => {
  const { api, second } = await accountWithRides();
  const shown = await listRides(second.sync.rides);
  expect(shown.map((r) => r.id).sort()).toEqual(["ride-a", "ride-b"]);
  for (const r of shown) expect(r.load).toBeGreaterThan(0);
  expect(api.downloads).toEqual([]);
  expect(await second.store.ids()).toEqual([]);
});

it("1036-S3 opening one Ride downloads that Ride's file alone, keeps it, and opening again downloads nothing", async () => {
  const { api, first, second } = await accountWithRides();
  const lines = await second.sync.rides.read("ride-a");
  expect(lines).toEqual(await first.store.read("ride-a"));
  expect(api.downloads).toEqual(["ride-a"]);
  expect(await second.store.ids()).toEqual(["ride-a"]);
  await second.sync.rides.read("ride-a");
  expect(api.downloads).toEqual(["ride-a"]);
});

it("1036-S4 a sync that brings a Ride finished elsewhere gives the summary and no file", async () => {
  const { api, second } = await accountWithRides();
  const row = api.rows.get("ride-a");
  expect(row?.summary).toBeTruthy();
  expect(await second.sync.rides.ids()).toContain("ride-a");
  expect(api.downloads).toEqual([]);
  expect(await second.store.ids()).toEqual([]);
});
