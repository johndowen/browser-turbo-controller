import {
  findInterruptedRide,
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

const signedOut: AuthClient = {
  user: () => null,
  token: async () => null,
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};

const offline: typeof fetch = async () => {
  throw new TypeError("offline");
};

const setup = (store: RideFileStore = memoryRideFileStore()) => {
  const device = memoryDeviceStore<RideUpload>();
  const sync = startRidesSync({
    store,
    device,
    load: async () => signedOut,
    fetcher: offline,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  return { store, device, sync };
};

const start = (store: RideFileStore, id: string) => {
  let now = 1_700_000_000_000;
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
  return r.ride;
};

const held = async (d: ReturnType<typeof setup>) =>
  (await d.device.outbox.load("rides.sendQueue")).map((e) => e.id);

it("976-S1 finishing a Ride on the Ride screen's store makes the Rides module hold it", async () => {
  const i = setup();
  const ride = start(i.sync.rides, "ride-1");
  expect(await held(i)).toEqual([]);
  ride.finish();
  await vi.advanceTimersByTimeAsync(10);
  expect(await held(i)).toEqual(["ride-1"]);
});

it("976-S2 a Ride recovered after the browser closed is offered and, once finished, is held by the Rides module", async () => {
  const files = memoryRideFileStore();
  start(files, "ride-r");
  const i = setup(files);
  const found = await findInterruptedRide(i.sync.rides);
  expect(found?.id).toBe("ride-r");
  expect(await held(i)).toEqual([]);
  let now = (found?.state.lastTs ?? 0) + 1000;
  const result = Ride.recover({
    file: i.sync.rides.file("ride-r", found?.lines),
    clock: { now: () => now },
  });
  if (!result.ok) throw new Error(result.message);
  now += 1000;
  result.ride.finish();
  await vi.advanceTimersByTimeAsync(10);
  expect(await held(i)).toEqual(["ride-r"]);
});

it("976-S3 a signed-out offline device starts, rides and finishes a Ride without waiting", async () => {
  const i = setup();
  const ride = start(i.sync.rides, "ride-o");
  expect(ride.finish().ok).toBe(true);
  await vi.advanceTimersByTimeAsync(10);
  expect(await held(i)).toEqual(["ride-o"]);
});
