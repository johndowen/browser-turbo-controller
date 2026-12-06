import { readdirSync, readFileSync } from "node:fs";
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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  let calls = 0;
  const fetcher: typeof fetch = async (url, init) => {
    calls++;
    const u = new URL(String(url), "http://x");
    if (u.pathname !== "/api/records-rides") return json({}, 404);
    const id = u.searchParams.get("id");
    if (init?.method === "PUT") {
      const ride = JSON.parse(String(init.body)) as RideUpload;
      puts.push(ride.id);
      const held = rows.get(ride.id);
      const version = (held?.version ?? 0) + 1;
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
  return { fetcher, rows, puts, calls: () => calls };
};

const instance = (
  api: ReturnType<typeof recordsApi>,
  signedIn: () => boolean = () => true,
) => {
  const store = memoryRideFileStore();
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

describe("963 the app syncs Rides through the records API", () => {
  it("963-S1 old finished Ride Files are listed by the Rides module and pushed once", async () => {
    const api = recordsApi();
    const store = memoryRideFileStore();
    finish(store, "old1", 1_700_000_000_000);
    finish(store, "old2", 1_700_001_000_000);
    const device = memoryDeviceStore<RideUpload>();
    const sync = startRidesSync({
      store,
      device,
      load: async () => auth(() => true),
      fetcher: api.fetcher,
      onApplied: () => {},
      enabled: () => true,
      signInWaitMs: () => 1000,
      timeoutMs: 10_000,
    });
    await vi.advanceTimersByTimeAsync(2000);
    sync.trigger();
    await vi.advanceTimersByTimeAsync(2000);
    expect((await device.load("rides")).map((r) => r.id).sort()).toEqual([
      "old1",
      "old2",
    ]);
    expect([...api.puts].sort()).toEqual(["old1", "old2"]);
  });

  it("963-S2 a Ride finished on one instance reaches the other as a Ride File and in its history", async () => {
    const api = recordsApi();
    const first = instance(api);
    const second = instance(api);
    await vi.advanceTimersByTimeAsync(2000);
    finish(first.store, "ride-a", 1_700_000_000_000);
    first.sync.trigger();
    await vi.advanceTimersByTimeAsync(2000);
    second.sync.trigger();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await second.store.ids()).toEqual(["ride-a"]);
    expect((await listRides(second.store)).map((r) => r.id)).toEqual([
      "ride-a",
    ]);
  });

  it("963-S3 finishing needs no sign-in or network, and the Ride is pushed once signed in", async () => {
    const api = recordsApi();
    let signedIn = false;
    const a = instance(api, () => signedIn);
    finish(a.store, "offline", 1_700_000_000_000);
    await vi.advanceTimersByTimeAsync(2000);
    expect(api.calls()).toBe(0);
    expect(await a.store.ids()).toEqual(["offline"]);
    signedIn = true;
    a.sync.trigger(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(api.puts).toEqual(["offline"]);
  });

  it("963-S4 no web code calls the old Ride endpoint /api/rides", () => {
    const dir = join(__dirname);
    const offenders = readdirSync(dir)
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .filter((f) => /\/api\/rides\b/.test(readFileSync(join(dir, f), "utf8")));
    expect(offenders).toEqual([]);
  });
});
