import {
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
import { getSyncStatuses, syncRidesNow } from "./syncStatus.js";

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
    name: id,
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
  let offline = false;
  const rows = new Map<string, RideUpload & { version: number }>();
  const puts: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    if (offline) throw new Error("offline");
    const u = new URL(String(url), "http://x");
    if (u.pathname !== "/api/records-rides") return json({}, 404);
    const id = u.searchParams.get("id");
    if (init?.method === "PUT") {
      const ride: RideUpload = JSON.parse(String(init.body));
      puts.push(ride.id);
      const version = (rows.get(ride.id)?.version ?? 0) + 1;
      rows.set(ride.id, { ...ride, version });
      return json({ ok: true, version });
    }
    if (id === null)
      return json({
        rides: [...rows.values()].map(({ lines: _l, ...info }) => info),
      });
    const row = rows.get(id);
    return row ? json({ lines: row.lines }) : json({}, 404);
  };
  return {
    fetcher,
    puts,
    setOffline: (v: boolean) => {
      offline = v;
    },
  };
};

const instance = (
  api: ReturnType<typeof recordsApi>,
  store: RideFileStore,
  device = memoryDeviceStore<RideUpload>(),
) => ({
  store,
  device,
  sync: startRidesSync({
    store,
    device,
    load: async () => auth,
    fetcher: api.fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  }),
});

const settle = async () => {
  await vi.advanceTimersByTimeAsync(2000);
};

it("1098-S1 a finished Ride the account has not confirmed is in the outbox when the change first loads and uploads once", async () => {
  const api = recordsApi();
  const store = memoryRideFileStore();
  finish(store, "unconfirmed", 1_700_000_000_000);
  api.setOffline(true);
  const { sync } = instance(api, store);
  await settle();
  sync.trigger(true);
  await settle();
  expect(api.puts).toEqual([]);
  api.setOffline(false);
  sync.trigger(true);
  await settle();
  sync.trigger(true);
  await settle();
  expect(api.puts).toEqual(["unconfirmed"]);
});

it("1098-S2 a Ride the account has confirmed is not uploaded again on later syncs unless its file changed", async () => {
  const api = recordsApi();
  const store = memoryRideFileStore();
  finish(store, "confirmed", 1_700_000_000_000);
  const { sync } = instance(api, store);
  await settle();
  sync.trigger(true);
  await settle();
  expect(api.puts).toEqual(["confirmed"]);
  sync.trigger(true);
  await settle();
  sync.trigger(true);
  await settle();
  expect(api.puts).toEqual(["confirmed"]);
});

it("1783-S1 a sent Ride leaves no upload list or upload time on the device", async () => {
  const api = recordsApi();
  const store = memoryRideFileStore();
  finish(store, "r", 1_700_000_000_000);
  const { device, sync } = instance(api, store);
  await settle();
  sync.trigger(true);
  await settle();
  sync.trigger(true);
  await settle();
  expect(api.puts).toEqual(["r"]);
  expect(await device.outbox.load("rides.uploads")).toEqual([]);
  expect(await device.outbox.load("rides.uploaded")).toEqual([]);
  expect(await device.outbox.load("rides.uploadedAt")).toEqual([]);
});

it("1790-S2 a finished Ride the account lacks is queued once and saved once with the waiting one", async () => {
  const api = recordsApi();
  const store = memoryRideFileStore();
  finish(store, "old", 1_700_000_000_000);
  finish(store, "waiting", 1_700_100_000_000);
  const device = memoryDeviceStore<RideUpload>();
  await device.outbox.save("rides.sendQueue", [
    { id: "waiting", failures: 1, lastTriedAt: 0 },
  ]);
  const { sync } = instance(api, store, device);
  await settle();
  sync.trigger(true);
  await settle();
  sync.trigger(true);
  await settle();
  expect([...api.puts].sort()).toEqual(["old", "waiting"]);
  expect(await device.outbox.load("rides.sendQueue")).toEqual([]);
});

it("1787-S1 a Ride finished online is saved once and the Rides store keeps no copy", async () => {
  const api = recordsApi();
  const { device, sync } = instance(api, memoryRideFileStore());
  await settle();
  finish(sync.rides, "live", 1_700_000_000_000);
  await settle();
  sync.trigger(true);
  await settle();
  sync.trigger(true);
  await settle();
  expect(api.puts).toEqual(["live"]);
  expect(await device.load("rides")).toEqual([]);
});

it("1787-S2 a Ride finished offline waits in the queue and is saved once later", async () => {
  const api = recordsApi();
  api.setOffline(true);
  vi.stubGlobal("navigator", { onLine: false });
  const { device, sync } = instance(api, memoryRideFileStore());
  await settle();
  finish(sync.rides, "live", 1_700_000_000_000);
  await settle();
  expect(
    (await device.outbox.load("rides.sendQueue")).map((e) => e.id),
  ).toEqual(["live"]);
  vi.stubGlobal("navigator", { onLine: true });
  api.setOffline(false);
  sync.trigger(true);
  await settle();
  sync.trigger(true);
  await settle();
  expect(api.puts).toEqual(["live"]);
  expect(await device.outbox.load("rides.sendQueue")).toEqual([]);
  expect(await device.load("rides")).toEqual([]);
});

it("1787-S4 a second page with an empty queue does not send a Ride the account holds again", async () => {
  const api = recordsApi();
  const store = memoryRideFileStore();
  finish(store, "known", 1_700_000_000_000);
  const device = memoryDeviceStore<RideUpload>();
  const first = instance(api, store, device);
  await settle();
  first.sync.trigger(true);
  await settle();
  const second = instance(api, store, device);
  await settle();
  second.sync.trigger(true);
  await settle();
  second.sync.trigger(true);
  await settle();
  expect(api.puts).toEqual(["known"]);
});

it("1787-S5 an unconfirmed copy in the Rides store is saved once and then dropped", async () => {
  const api = recordsApi();
  const store = memoryRideFileStore();
  finish(store, "legacy", 1_700_000_000_000);
  const device = memoryDeviceStore<RideUpload>();
  const copy: RideUpload = JSON.parse(
    JSON.stringify({
      id: "legacy",
      startedAt: 1_700_000_000_000,
      durationSeconds: 30,
      load: 1,
      source: "recorded",
      name: "legacy",
      summary: {},
      lines: await store.read("legacy"),
    }),
  );
  await device.save("rides", [copy]);
  const { sync } = instance(api, store, device);
  await settle();
  sync.trigger(true);
  await settle();
  sync.trigger(true);
  await settle();
  expect(api.puts).toEqual(["legacy"]);
  expect(await device.load("rides")).toEqual([]);
});

it("1807-S3 a Ride waits while no one is signed in, then is saved after sign-in and a return", async () => {
  const api = recordsApi();
  const store = memoryRideFileStore();
  finish(store, "waiting", 1_700_000_000_000);
  const device = memoryDeviceStore<RideUpload>();
  await device.outbox.save("rides.sendQueue", [
    { id: "waiting", failures: 1, lastTriedAt: 0 },
  ]);
  const handlers = new Map<string, Array<() => void>>();
  const on = (n: string, h: () => void) =>
    handlers.set(n, [...(handlers.get(n) ?? []), h]);
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: on,
  });
  vi.stubGlobal("window", { addEventListener: on });
  let user: ReturnType<AuthClient["user"]> = null;
  const late: AuthClient = { ...auth, user: () => user };
  startRidesSync({
    store,
    device,
    load: async () => late,
    fetcher: api.fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  await vi.advanceTimersByTimeAsync(3_500);
  expect(getSyncStatuses().rides?.error).toBe(
    "You are not signed in on this device.",
  );
  expect(api.puts).toEqual([]);
  user = { id: "u1", name: null, email: null };
  for (const h of handlers.get("visibilitychange") ?? []) h();
  await settle();
  await settle();
  expect(api.puts).toEqual(["waiting"]);
});

it("1928-S5 a Ride finished just before syncRidesNow is sent by the run it waits for", async () => {
  let release: (() => void) | undefined;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  const puts: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const u = new URL(String(url), "http://x");
    if (init?.method === "PUT") {
      puts.push(JSON.parse(String(init.body)).id);
      await gate;
      return json({ ok: true, version: 1 });
    }
    return u.searchParams.get("id") === null
      ? json({ rides: [] })
      : json({}, 404);
  };
  const sync = startRidesSync({
    store: memoryRideFileStore(),
    device: memoryDeviceStore<RideUpload>(),
    load: async () => auth,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 0,
    wait: async () => {},
  });
  await settle();
  expect(puts).toEqual([]);
  finish(sync.rides, "new", 1_700_000_000_000);
  let answer: unknown;
  void syncRidesNow().then((v) => {
    answer = v;
  });
  await settle();
  expect(answer).toBeUndefined();
  expect(puts).toHaveLength(1);
  release?.();
  await settle();
  expect(answer).toEqual({ ok: true });
});
