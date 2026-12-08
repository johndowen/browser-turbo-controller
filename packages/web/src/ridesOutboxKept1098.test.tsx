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

it("1098-S3 a finished Ride uploads once and finishing needs no network", async () => {
  const api = recordsApi();
  const store = memoryRideFileStore();
  api.setOffline(true);
  finish(store, "kept", 1_700_000_000_000);
  const { sync } = instance(api, store);
  await settle();
  expect(await store.ids()).toEqual(["kept"]);
  api.setOffline(false);
  sync.trigger(true);
  await settle();
  sync.trigger(true);
  await settle();
  expect(api.puts).toEqual(["kept"]);
});
