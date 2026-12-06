import {
  type DeviceStore,
  listRides,
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideFileStore,
  type RideUpload,
  rideListCacheOn,
  simulatedTurbo,
} from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { startRidesSync } from "./ridesSync.js";

const data = new Map<string, string>();
beforeEach(() => {
  data.clear();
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

const COUNT = 200;
const recordedLines = async (): Promise<string[]> => {
  const files = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const r = Ride.start({
    name: "Ride",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file("t"),
  });
  if (!r.ok) throw new Error(r.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    r.ride.tick();
  }
  r.ride.finish();
  return files.read("t");
};
const held = (lines: string[]): RideUpload[] => {
  return Array.from({ length: COUNT }, (_, i) => ({
    id: `ride-${i}`,
    startedAt: 1_700_000_000_000 + i * 86_400_000,
    durationSeconds: 30,
    load: 10,
    source: "recorded",
    name: `Ride ${i}`,
    lines,
  }));
};

const fetcher =
  (lines: string[]): typeof fetch =>
  async (url) => {
    const u = new URL(String(url), "http://x");
    if (u.searchParams.get("id") === null)
      return new Response(
        JSON.stringify({
          rides: held(lines).map(({ lines: _l, ...info }) => ({
            ...info,
            version: 1,
          })),
        }),
      );
    return new Response(JSON.stringify({ lines }));
  };

const counted = (lines: string[]) => {
  const counts = { deviceLoads: 0, fileReads: 0 };
  const inner = memoryDeviceStore<RideUpload>({ rides: held(lines) });
  const device: DeviceStore<RideUpload> = {
    ...inner,
    load: async (kind) => {
      if (kind === "rides") counts.deviceLoads++;
      return inner.load(kind);
    },
  };
  const files = memoryRideFileStore();
  const store: RideFileStore = {
    ...files,
    read: async (id) => {
      counts.fileReads++;
      return files.read(id);
    },
  };
  return { counts, device, store, lines };
};

const open = (c: ReturnType<typeof counted>) =>
  startRidesSync({
    store: c.store,
    device: c.device,
    load: async () => auth,
    fetcher: fetcher(c.lines),
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
const cache = rideListCacheOn({
  getItem: (k) => data.get(k) ?? null,
  setItem: (k, v) => void data.set(k, v),
});

it("1003-S1 opening the Calendar again, even after a reload, loads no Ride's lines", async () => {
  const c = counted(await recordedLines());
  const first = open(c);
  await vi.advanceTimersByTimeAsync(2000);
  const shown = await listRides(first.rides, cache);
  await cache.save(new Map(shown.map((r) => [r.id, r])));
  expect(shown).toHaveLength(COUNT);
  await vi.advanceTimersByTimeAsync(2000);

  const reloaded = open(c);
  await vi.advanceTimersByTimeAsync(2000);
  c.counts.deviceLoads = 0;
  c.counts.fileReads = 0;
  const again = await listRides(reloaded.rides, cache);
  expect(again).toHaveLength(COUNT);
  expect(c.counts).toEqual({ deviceLoads: 0, fileReads: 0 });
});

it("1003-S2 a sync that finds nothing new loads each Ride's lines at most once", async () => {
  const c = counted(await recordedLines());
  const sync = open(c);
  sync.trigger();
  await vi.advanceTimersByTimeAsync(5000);
  expect(c.counts.deviceLoads).toBeLessThanOrEqual(1);
  expect(c.counts.fileReads).toBeLessThanOrEqual(COUNT);
});
