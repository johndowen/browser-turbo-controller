import "fake-indexeddb/auto";
import {
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideUpload,
  simulatedTurbo,
} from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { startRidesSync } from "./ridesSync.js";

const auth: AuthClient = {
  user: () => ({ id: "u1", name: null, email: null }),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};

beforeEach(() => {
  const none = () => {};
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: none,
    removeEventListener: none,
  });
  vi.stubGlobal("window", {
    addEventListener: none,
    removeEventListener: none,
  });
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settle = async () => {
  for (let i = 0; i < 40; i++) {
    await vi.advanceTimersByTimeAsync(50);
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
};

it("1488-S3 a failing delete does not stop a waiting Ride reaching the account", async () => {
  let putStatus = 503;
  const puts: string[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    const method = init?.method ?? "GET";
    if (method === "PUT") {
      puts.push(JSON.parse(String(init?.body)).id);
      return putStatus === 503
        ? new Response("no", { status: 503 })
        : new Response(JSON.stringify({ ok: true, version: 1 }));
    }
    if (method === "DELETE") return new Response("no", { status: 500 });
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 1 }));
  };
  const device = memoryDeviceStore<RideUpload>();
  const store = memoryRideFileStore();
  const sync = startRidesSync({
    store,
    device,
    load: async () => auth,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  await settle();
  let now = Date.parse("2026-12-05T08:00:00Z");
  const turbo = simulatedTurbo();
  const r = Ride.start({
    name: "new",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: sync.rides.file("new"),
  });
  if (!r.ok) throw new Error(r.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    r.ride.tick();
  }
  r.ride.finish();
  await settle();
  await sync.delete("gone");
  await settle();
  expect((await device.outbox.load("rides.sendQueue")).length).toBe(1);
  const before = puts.length;
  putStatus = 200;
  startRidesSync({
    store,
    device,
    load: async () => auth,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  await settle();
  expect(puts.slice(before)).toContain("new");
  expect(await device.outbox.load("rides.sendQueue")).toEqual([]);
});
