import "fake-indexeddb/auto";
import {
  importedServerId,
  memoryDeviceStore,
  memoryRideFileStore,
  Ride,
  type RideUpload,
  simulatedTurbo,
} from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { startRidesSync } from "./ridesSync.js";

const authOf = (user: AuthClient["user"]): AuthClient => ({
  user,
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
});
const auth = authOf(() => ({ id: "u1", name: null, email: null }));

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

const record = (
  store: ReturnType<typeof memoryRideFileStore>,
  id: string,
  finish: boolean,
) => {
  let now = Date.parse("2026-12-05T08:00:00Z");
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
  if (finish) r.ride.finish();
};

const world = (
  store: ReturnType<typeof memoryRideFileStore>,
  device: ReturnType<typeof memoryDeviceStore<RideUpload>>,
  a: AuthClient,
  putStatus = 200,
) => {
  const puts: { id: string; lines: string[] }[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    if ((init?.method ?? "GET") === "PUT") {
      puts.push(JSON.parse(String(init?.body)));
      return putStatus === 200
        ? new Response(JSON.stringify({ ok: true, version: 1 }))
        : new Response("{}", { status: putStatus });
    }
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 1 }));
  };
  const sync = startRidesSync({
    store,
    device,
    load: async () => a,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  return { sync, puts };
};

const finishedUpload = async (id: string): Promise<RideUpload> => {
  const s = memoryRideFileStore();
  record(s, "src", true);
  return {
    id,
    startedAt: 1_700_000_000_000,
    durationSeconds: 30,
    load: null,
    source: "recorded",
    name: id,
    lines: await s.read("src"),
  };
};

it("1489-S1 an interrupted Ride never joins the upload queue and nothing is sent", async () => {
  const store = memoryRideFileStore();
  record(store, "int", false);
  const device = memoryDeviceStore<RideUpload>();
  const { sync, puts } = world(store, device, auth);
  await settle();
  sync.trigger(true);
  await settle();
  expect(await device.outbox.load("rides.uploads")).toEqual([]);
  expect(await device.outbox.load("rides.sendQueue")).toEqual([]);
  expect(puts.length).toBe(0);
});

it("1489-S2 Discard leaves the interrupted Ride nowhere", async () => {
  const store = memoryRideFileStore();
  record(store, "int", false);
  const device = memoryDeviceStore<RideUpload>();
  const { sync, puts } = world(store, device, auth);
  await settle();
  sync.trigger(true);
  await settle();
  store.file("int").clear();
  sync.trigger(true);
  await settle();
  expect(await store.ids()).toEqual([]);
  expect(await device.outbox.load("rides.uploads")).toEqual([]);
  expect(puts.length).toBe(0);
});

it("1489-S3 reading a held Ride writes no Ride File", async () => {
  const old = await finishedUpload("old");
  const store = memoryRideFileStore();
  const device = memoryDeviceStore<RideUpload>({ rides: [old] });
  const { sync } = world(
    store,
    device,
    authOf(() => null),
  );
  expect(await sync.rides.read("old")).toEqual([]);
  expect(await store.ids()).toEqual([]);
});

it("1489-S4 a held Ride is sent once and no Ride File is written", async () => {
  const fresh = await finishedUpload("new");
  const store = memoryRideFileStore();
  const device = memoryDeviceStore<RideUpload>({ rides: [fresh] });
  const { puts } = world(store, device, auth);
  await settle();
  expect(puts.length).toBe(1);
  expect(puts[0]?.id).toBe("new");
  expect(puts[0]?.lines).toEqual([...fresh.lines]);
  expect(await store.ids()).toEqual([]);
});

const finishThroughSync = async (putStatus: number) => {
  const store = memoryRideFileStore();
  const device = memoryDeviceStore<RideUpload>({});
  const { sync, puts } = world(store, device, auth, putStatus);
  await settle();
  sync.trigger(true);
  await settle();
  let now = Date.parse("2026-12-05T08:00:00Z");
  const turbo = simulatedTurbo();
  const r = Ride.start({
    name: "fin",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: sync.rides.file("fin"),
  });
  if (!r.ok) throw new Error(r.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    r.ride.tick();
  }
  r.ride.finish();
  const answer = sync.sent("fin");
  await settle();
  return { answer: await answer, puts };
};

it("2098-S4 a Ride finished through sync.rides answers saved after its one PUT, queued on a 500", async () => {
  const ok = await finishThroughSync(200);
  expect(ok.answer).toBe("saved");
  expect(ok.puts.filter((p) => p.id === "fin").length).toBe(1);
  const bad = await finishThroughSync(500);
  expect(bad.answer).toBe("queued");
});

const finishRide = (sync: ReturnType<typeof startRidesSync>) => {
  let now = Date.parse("2026-12-05T08:00:00Z");
  const turbo = simulatedTurbo();
  const r = Ride.start({
    name: "fin",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: sync.rides.file("fin"),
  });
  if (!r.ok) throw new Error(r.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 30; i++) {
    now += 1000;
    r.ride.tick();
  }
  r.ride.finish();
};

const worldWith = (
  answer: (n: number) => Promise<Response> | Response | null,
) => {
  const puts: { id: string }[] = [];
  const fetcher: typeof fetch = async (_url, init) => {
    if ((init?.method ?? "GET") === "PUT") {
      puts.push(JSON.parse(String(init?.body)));
      const r = answer(puts.length);
      if (r) return r;
      return new Response(JSON.stringify({ ok: true, version: 1 }));
    }
    return new Response(JSON.stringify({ rides: [], deleted: [], cursor: 1 }));
  };
  const sync = startRidesSync({
    store: memoryRideFileStore(),
    device: memoryDeviceStore<RideUpload>({}),
    load: async () => auth,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  return { sync, puts };
};

it("2101-S2 resend sends a queued Ride again and answers saved with two PUTs", async () => {
  const { sync, puts } = worldWith((n) =>
    n === 1 ? new Response("{}", { status: 500 }) : null,
  );
  await settle();
  sync.trigger(true);
  await settle();
  finishRide(sync);
  expect(await sync.sent("fin")).toBe("queued");
  const again = await sync.resend("fin");
  await settle();
  expect(again).toBe("saved");
  expect(puts.map((p) => p.id)).toEqual(["fin", "fin"]);
});

it("2101-S3 resend while a PUT is held answers queued and sends no second PUT", async () => {
  const { sync, puts } = worldWith((n) =>
    n === 1 ? new Promise<Response>(() => {}) : null,
  );
  await settle();
  sync.trigger(true);
  await settle();
  finishRide(sync);
  await settle();
  const again = await sync.resend("fin");
  await settle();
  expect(again).toBe("queued");
  expect(puts.length).toBe(1);
});

const rideLine = JSON.stringify({
  type: "outdoor-ride",
  ts: 1700000000000,
  ride: {
    identity: "1700000000000:serial-1",
    startedAt: 1700000000000,
    samples: [0, 1000, 2000].map((d) => ({
      ts: 1700000000000 + d,
      power: 200,
      heartRate: null,
      cadence: null,
      speed: null,
      distance: null,
    })),
    summary: {
      durationSeconds: 3,
      elapsedSeconds: 3,
      averagePower: 200,
      averageHeartRate: null,
      averageCadence: null,
      maxPower: 200,
      maxHeartRate: null,
      averageSpeed: null,
      distanceMeters: null,
    },
    load: { load: 1, method: "power", ftp: 200, thresholdHeartRate: null },
  },
});
const routeLine = JSON.stringify({
  type: "outdoor-route",
  ts: 1700000000000,
  points: [
    [1700000000000, 51.5, -0.1],
    [1700000001000, 51.50001, -0.10002],
    [1700000002000, 51.50002, -0.10004],
  ],
});

it("2194-S2 a route line appended to a synced Ride reaches the account", async () => {
  const store = memoryRideFileStore();
  const id = "outdoor:1700000000000:serial-1";
  store.file(id).append(rideLine);
  const device = memoryDeviceStore<RideUpload>();
  const { sync, puts } = world(store, device, auth);
  await settle();
  sync.rides.file(id, [rideLine]).append(routeLine);
  await settle();
  const last = puts[puts.length - 1];
  expect(last?.id).toBe(importedServerId(id));
  expect(last?.lines).toEqual([rideLine, routeLine]);
});
