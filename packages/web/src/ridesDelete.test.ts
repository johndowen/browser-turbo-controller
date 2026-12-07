import { readFileSync } from "node:fs";
import { join } from "node:path";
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

const browser = () => {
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
};
beforeEach(() => {
  browser();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const auth = (signedIn: () => boolean): AuthClient => ({
  user: () => (signedIn() ? { id: "u1", name: null, email: null } : null),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
});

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
  const rows = new Map<string, RideUpload & { version: number }>();
  const puts: string[] = [];
  const deletes: string[] = [];
  const state = { online: true };
  let calls = 0;
  const fetcher: typeof fetch = async (url, init) => {
    if (!state.online) throw new TypeError("offline");
    calls++;
    const u = new URL(String(url), "http://x");
    if (u.pathname !== "/api/records-rides") return json({}, 404);
    const id = u.searchParams.get("id");
    if (init?.method === "PUT") {
      const ride: RideUpload = JSON.parse(String(init.body));
      puts.push(ride.id);
      const held = rows.get(ride.id);
      const version = (held?.version ?? 0) + 1;
      rows.set(ride.id, { ...ride, version });
      return json({ ok: true, version });
    }
    if (init?.method === "DELETE") {
      calls--;
      deletes.push(String(id));
      rows.delete(String(id));
      return json({ ok: true });
    }
    if (id === null)
      return json({
        rides: [...rows.values()].map(({ lines: _l, ...info }) => info),
      });
    const row = rows.get(id);
    return row ? json({ lines: row.lines }) : json({}, 404);
  };
  return { fetcher, rows, puts, deletes, state, calls: () => calls };
};

const instance = (
  api: ReturnType<typeof recordsApi>,
  signedIn: () => boolean = () => true,
  store: RideFileStore = memoryRideFileStore(),
) => {
  const device = memoryDeviceStore<RideUpload>();
  const sync = startRidesSync({
    store,
    device,
    load: async () => auth(signedIn),
    fetcher: api.fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  return { store, device, sync };
};

it("964-S1 a Ride deleted on one instance is gone from both and stays deleted on the account", async () => {
  const api = recordsApi();
  const first = instance(api);
  const second = instance(api);
  await vi.advanceTimersByTimeAsync(2000);
  finish(first.store, "ride-a", 1_700_000_000_000);
  first.sync.trigger();
  await vi.advanceTimersByTimeAsync(2000);
  second.sync.trigger();
  await vi.advanceTimersByTimeAsync(2000);
  expect(await second.sync.rides.ids()).toEqual(["ride-a"]);
  await second.sync.delete("ride-a");
  second.sync.trigger();
  await vi.advanceTimersByTimeAsync(2000);
  first.sync.trigger();
  await vi.advanceTimersByTimeAsync(2000);
  for (const i of [first, second]) {
    expect(await listRides(i.store)).toEqual([]);
    expect(await i.store.ids()).toEqual([]);
    expect(await i.device.load("rides")).toEqual([]);
  }
  expect([...api.rows.keys()]).toEqual([]);
});

it("964-S2 a Ride deleted while offline is deleted on the account later and not pushed again", async () => {
  const api = recordsApi();
  const a = instance(api);
  await vi.advanceTimersByTimeAsync(2000);
  finish(a.store, "ride-b", 1_700_000_000_000);
  a.sync.trigger();
  await vi.advanceTimersByTimeAsync(2000);
  expect([...api.rows.keys()]).toEqual(["ride-b"]);
  api.state.online = false;
  await a.sync.delete("ride-b");
  expect(await a.store.ids()).toEqual([]);
  expect([...api.rows.keys()]).toEqual(["ride-b"]);
  api.state.online = true;
  a.sync.trigger(true);
  await vi.advanceTimersByTimeAsync(2000);
  expect([...api.rows.keys()]).toEqual([]);
  expect(api.puts).toEqual(["ride-b"]);
});

it("964-S3 deleting a Ride no longer reads or writes the deleted-Ride list", () => {
  for (const f of ["deleteRide.ts", "ridesSync.ts", "OutdoorRidePanel.tsx"])
    expect(readFileSync(join(__dirname, f), "utf8")).not.toMatch(
      /deletedRides/,
    );
});
