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

it("1487-S3 a finished Ride is the first request, sent before the deletions feed", async () => {
  const calls: string[] = [];
  const bodies: { id?: string }[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${String(url)}`);
    if (method === "PUT") {
      bodies.push({ id: JSON.parse(String(init?.body)).id });
      return new Response(JSON.stringify({ ok: true, version: 1 }));
    }
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 1 }));
  };
  const sync = startRidesSync({
    store: memoryRideFileStore(),
    device: memoryDeviceStore<RideUpload>(),
    load: async () => auth,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  await settle();
  calls.length = 0;
  bodies.length = 0;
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
  expect(calls[0]).toBe("PUT /api/records-rides");
  expect(bodies[0]?.id).toBe("new");
});

it("1870-S3 a Ride the account keeps refusing is tried 3 times with backoff, then waits unchanged", async () => {
  const puts: string[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    if ((init?.method ?? "GET") === "PUT") {
      const body: { id: string } = JSON.parse(String(init?.body));
      const id = body.id;
      puts.push(id);
      return id === "bad"
        ? new Response("{}", { status: 503 })
        : new Response(JSON.stringify({ ok: true, version: 1 }));
    }
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 1 }));
  };
  const files = memoryRideFileStore();
  for (const id of ["bad", "good"]) {
    let now = Date.parse("2026-12-05T08:00:00Z");
    const turbo = simulatedTurbo();
    const r = Ride.start({
      name: id,
      text: "Warmup\n-2m 50%",
      ftp: 200,
      turbo,
      heartRateStrap: null,
      clock: { now: () => now },
      file: files.file(id),
    });
    if (!r.ok) throw new Error(r.message);
    turbo.setPedalling(true);
    for (let i = 0; i < 30; i++) {
      now += 1000;
      r.ride.tick();
    }
    r.ride.finish();
  }
  const device = memoryDeviceStore<RideUpload>();
  const entry = (id: string) => ({ id, failures: 0, lastTriedAt: 0 });
  await device.outbox.save("rides.sendQueue", [entry("bad"), entry("good")]);
  const waits: number[] = [];
  startRidesSync({
    store: files,
    device,
    load: async () => auth,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
    wait: async (ms) => {
      waits.push(ms);
    },
  });
  await settle();
  expect(puts).toEqual(["good", "bad", "bad", "bad"]);
  expect(waits).toEqual([5000, 10000]);
  expect(await device.outbox.load("rides.sendQueue")).toEqual([entry("bad")]);
});

it("1877-S2 a deletion the account refuses is tried once per call and 3 times per sync go, with backoff", async () => {
  const deletes: string[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    if (init?.method === "DELETE") {
      const id = String(_url).split("id=").pop() ?? "";
      deletes.push(decodeURIComponent(id));
      return new Response("{}", { status: id === "bad" ? 500 : 200 });
    }
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 1 }));
  };
  const device = memoryDeviceStore<RideUpload>();
  const waits: number[] = [];
  const sync = startRidesSync({
    store: memoryRideFileStore(),
    device,
    load: async () => auth,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
    wait: async (ms) => {
      waits.push(ms);
    },
  });
  await settle();
  await sync.delete("bad");
  await sync.delete("ok");
  expect(deletes).toEqual(["bad", "bad", "ok"]);
  deletes.length = 0;
  waits.length = 0;
  sync.trigger();
  await settle();
  expect(deletes).toEqual(["bad", "bad", "bad"]);
  expect(waits).toEqual([5000, 10000]);
  expect(await device.outbox.load("rides.outbox")).toEqual([
    { id: "bad", failures: 0, lastTriedAt: 0 },
  ]);
});
