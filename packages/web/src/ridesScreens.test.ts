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

const open = (i: ReturnType<typeof instance>) => {
  const view = (i.sync as unknown as { rides?: RideFileStore }).rides;
  expect(view).toBeDefined();
  return view as RideFileStore;
};
const names = async (i: ReturnType<typeof instance>) =>
  (await listRides(open(i))).map((r) => r.id).sort();
const settle = async (...syncs: ReturnType<typeof instance>[]) => {
  for (const s of syncs) s.sync.trigger();
  await vi.advanceTimersByTimeAsync(2000);
};

it("975-S1 the Rides module holding three finished Rides shows all three to the screens", async () => {
  const api = recordsApi();
  const first = instance(api);
  const second = instance(api);
  await vi.advanceTimersByTimeAsync(2000);
  for (const [i, id] of ["a", "b", "c"].entries())
    finish(first.store, `ride-${id}`, 1_700_000_000_000 + i * 86_400_000);
  await settle(first);
  await settle(second);
  expect(await names(second)).toEqual(["ride-a", "ride-b", "ride-c"]);
  expect(await open(second).read("ride-a")).not.toEqual([]);
});

it("975-S2 a Ride brought by a sync shows on screens without a reload", async () => {
  const api = recordsApi();
  const first = instance(api);
  const second = instance(api);
  await vi.advanceTimersByTimeAsync(2000);
  const changes = vi.fn();
  const subscribe = (
    second.sync as unknown as { subscribe?: (f: () => void) => () => void }
  ).subscribe;
  expect(subscribe).toBeDefined();
  subscribe?.(changes);
  expect(await names(second)).toEqual([]);
  finish(first.store, "ride-n", 1_700_000_000_000);
  await settle(first);
  await settle(second);
  expect(changes).toHaveBeenCalled();
  expect(await names(second)).toEqual(["ride-n"]);
});

it("975-S3 a Ride deleted on another device disappears from screens after a sync", async () => {
  const api = recordsApi();
  const first = instance(api);
  const second = instance(api);
  await vi.advanceTimersByTimeAsync(2000);
  finish(first.store, "ride-d", 1_700_000_000_000);
  await settle(first);
  await settle(second);
  expect(await names(second)).toEqual(["ride-d"]);
  const changes = vi.fn();
  (
    second.sync as unknown as { subscribe?: (f: () => void) => () => void }
  ).subscribe?.(changes);
  await first.sync.delete("ride-d");
  await settle(first);
  await settle(second);
  expect(changes).toHaveBeenCalled();
  expect(await names(second)).toEqual([]);
});
