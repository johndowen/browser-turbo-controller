// biome-ignore-all lint/suspicious/noFocusedTests: false positive: `fit` is the FIT file test helper, not a focused test
import {
  type ActivitySource,
  memoryDeviceStore,
  memoryRideFileStore,
  type RideUpload,
} from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import * as ridesSync from "./ridesSync.js";

const { startRidesSync } = ridesSync;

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

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
const BASE = Math.round((Date.UTC(2026, 10, 1, 8) - FIT_EPOCH_MS) / 1000);
const THRESHOLDS = { ftp: 200, thresholdHeartRate: 170 };

function crc16(bytes: number[]): number {
  const table = [
    0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001,
    0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
  ];
  let crc = 0;
  for (const byte of bytes) {
    let tmp = table[crc & 0xf] ?? 0;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ (table[byte & 0xf] ?? 0);
    tmp = table[crc & 0xf] ?? 0;
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ (table[(byte >> 4) & 0xf] ?? 0);
  }
  return crc;
}
const le = (v: number, n: number) =>
  Array.from({ length: n }, (_, i) => Math.floor(v / 2 ** (8 * i)) & 0xff);

function fit(
  serial: number,
  seconds: number,
  power = 200,
  offset = 0,
): Uint8Array {
  const START = BASE + offset;
  const body: number[] = [];
  body.push(0x40, 0, 0, 0, 0, 3, 0, 1, 0x00, 3, 4, 0x8c, 4, 4, 0x86);
  body.push(0, 4, ...le(serial, 4), ...le(START, 4));
  body.push(
    0x41,
    0,
    0,
    20,
    0,
    4,
    253,
    4,
    0x86,
    3,
    1,
    2,
    5,
    4,
    0x86,
    7,
    2,
    0x84,
  );
  for (let t = 0; t < seconds; t++)
    body.push(
      1,
      ...le(START + t, 4),
      130,
      ...le(t * 5 * 100, 4),
      ...le(power, 2),
    );
  const header = [
    14,
    0x20,
    ...le(2132, 2),
    ...le(body.length, 4),
    0x2e,
    0x46,
    0x49,
    0x54,
  ];
  header.push(...le(crc16(header), 2));
  const all = [...header, ...body];
  return Uint8Array.from([...all, ...le(crc16(all), 2)]);
}

const auth: AuthClient = {
  user: () => ({ id: "u1", name: null, email: null }),
  token: async () => "tok",
  signInWithGoogle: async () => {},
  sendEmailCode: async () => {},
  verifyEmailCode: async () => {},
  signOut: async () => {},
};

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status });

const recordsApi = () => {
  const rows = new Map<string, RideUpload & { version: number }>();
  const puts: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const u = new URL(String(url), "http://x");
    const id = u.searchParams.get("id");
    if (init?.method === "PUT") {
      const ride: RideUpload = JSON.parse(String(init.body));
      puts.push(ride.id);
      rows.set(ride.id, { ...ride, version: 1 });
      return json({ ok: true, version: 1 });
    }
    if (init?.method === "DELETE") {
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
  return { fetcher, puts };
};

const instance = (api: ReturnType<typeof recordsApi>) => {
  const store = memoryRideFileStore();
  const device = memoryDeviceStore<RideUpload>();
  const sync = startRidesSync({
    store,
    device,
    load: async () => auth,
    fetcher: api.fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  return { store, device, sync };
};

const held = async (i: ReturnType<typeof instance>) =>
  (await i.device.load("rides")).length;

const CREDS = { athleteId: "i1", apiKey: "k" };
const RANGE = { from: "2026-11-01", to: "2026-11-30" };
const sourceOf = (serials: number[]): ActivitySource => ({
  list: async () => ({
    ok: true,
    value: serials.map((n) => ({
      id: `act${n}`,
      name: `Ride ${n}`,
      startedAt: Date.UTC(2026, 10, 1, 8) + n * 86_400_000,
    })),
  }),
  download: async (a) => ({
    ok: true,
    value: fit(Number(a.id.slice(3)), 600, 200, Number(a.id.slice(3)) * 86400),
  }),
});
const syncWith = (i: ReturnType<typeof instance>, serials: number[]) => {
  expect(typeof ridesSync.syncIntervalsThroughRides).toBe("function");
  return ridesSync.syncIntervalsThroughRides(
    RANGE,
    CREDS,
    sourceOf(serials),
    THRESHOLDS,
    i.sync.rides,
  );
};

it("978-S1 an intervals.icu activity the device does not have is held by the Rides module and pushed at the next sync", async () => {
  const api = recordsApi();
  const i = instance(api);
  await syncWith(i, [1]);
  await vi.advanceTimersByTimeAsync(10);
  expect(api.puts).toHaveLength(1);
  i.sync.trigger();
  await vi.advanceTimersByTimeAsync(5000);
  expect(api.puts).toHaveLength(1);
});

it("978-S2 an intervals.icu Ride the Rider deleted is not brought back by the next sync", async () => {
  const i = instance(recordsApi());
  await syncWith(i, [2]);
  await vi.advanceTimersByTimeAsync(10);
  const [id] = await i.sync.rides.ids();
  await i.sync.delete(String(id));
  await syncWith(i, [2]);
  await vi.advanceTimersByTimeAsync(10);
  expect(await i.sync.rides.ids()).toEqual([]);
  expect(await held(i)).toBe(0);
});

it("978-S3 a Ride already brought in from intervals.icu appears once after syncing again", async () => {
  const api = recordsApi();
  const i = instance(api);
  await syncWith(i, [3]);
  await syncWith(i, [3]);
  await vi.advanceTimersByTimeAsync(10);
  expect(await i.sync.rides.ids()).toHaveLength(1);
  expect(api.puts).toHaveLength(1);
});

it("2388-S3 a new instance skips an activity the account already holds", async () => {
  const api = recordsApi();
  const start = Date.UTC(2026, 10, 1, 8) + 86_400_000;
  await api.fetcher("/api/records-rides", {
    method: "PUT",
    body: JSON.stringify({
      id: "seeded",
      startedAt: start,
      durationSeconds: 600,
      load: 10,
      source: "indoor",
      name: "Other device",
      lines: [],
    }),
  });
  const i = instance(api);
  const r = await syncWith(i, [1, 2]);
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  expect(r.activities.map((a) => a.status)).toEqual(["recorded", "imported"]);
  await vi.advanceTimersByTimeAsync(10);
  expect(api.puts).toHaveLength(2);
  expect(api.puts[0]).toBe("seeded");
  expect(api.puts[1]).not.toBe("seeded");
});

it("2388-S5 with accounts off the account is not asked", async () => {
  const api = recordsApi();
  const start = Date.UTC(2026, 10, 1, 8) + 86_400_000;
  await api.fetcher("/api/records-rides", {
    method: "PUT",
    body: JSON.stringify({
      id: "seeded",
      startedAt: start,
      durationSeconds: 600,
      load: 10,
      source: "indoor",
      name: "Other device",
      lines: [],
    }),
  });
  const asked = await syncWith(instance(api), [1]);
  expect(asked.ok && asked.activities.map((a) => a.status)).toEqual([
    "recorded",
  ]);
  const urls: string[] = [];
  const store = memoryRideFileStore();
  const sync = startRidesSync({
    store,
    device: memoryDeviceStore<RideUpload>(),
    load: async () => auth,
    fetcher: async (url, init) => {
      urls.push(String(url));
      return api.fetcher(url, init);
    },
    onApplied: () => {},
    enabled: () => false,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  const r = await ridesSync.syncIntervalsThroughRides(
    RANGE,
    CREDS,
    sourceOf([1]),
    THRESHOLDS,
    sync.rides,
  );
  expect(r.ok && r.activities.map((a) => a.status)).toEqual(["imported"]);
  expect(urls.filter((u) => u === "/api/records-rides")).toEqual([]);
});

it("2397-S2 an intervals.icu sync gives up when the account does not answer the list of Rides in time", async () => {
  const api = recordsApi();
  const hung: typeof fetch = (input, init) => {
    const url = typeof input === "string" ? input : String(input);
    return (init?.method ?? "GET") === "GET" && url === "/api/records-rides"
      ? new Promise<Response>(() => {})
      : api.fetcher(input, init);
  };
  const i = instance({ ...api, fetcher: hung });
  const started = syncWith(i, [1]);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(await Promise.race([started, Promise.resolve("pending")])).toEqual({
    ok: false,
    reason: "network",
    message:
      "Could not read the Rides on your account, so nothing was brought in. Check your connection and try again.",
  });
  expect(await i.sync.rides.ids()).toEqual([]);
});
