// biome-ignore-all lint/suspicious/noFocusedTests: false positive: `fit` is the FIT file test helper, not a focused test
import {
  Library,
  memoryDeletedRides,
  memoryDeviceStore,
  memoryLibraryStore,
  memoryRideFileStore,
  parseBackup,
  type RideUpload,
} from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { importFitThroughRides, startRidesSync } from "./ridesSync.js";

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
  const deleted = memoryDeletedRides();
  const sync = startRidesSync({
    store,
    device,
    deleted,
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

const mod = (await import("./ridesBackup.js").catch(() => undefined)) as
  | typeof import("./ridesBackup.js")
  | undefined;

const library = () => Library.open(memoryLibraryStore(), () => "w1");

const rideIn = async (serial: number) => {
  const other = instance(recordsApi());
  await importFitThroughRides(
    [{ name: "a.fit", bytes: fit(serial, 600) }],
    THRESHOLDS,
    other.sync.rides,
  );
  await vi.advanceTimersByTimeAsync(10);
  return other;
};

it("979-S1 a backup holds the Rides the Rides module holds", async () => {
  expect(mod).toBeDefined();
  const i = await rideIn(11);
  const text = await mod?.backupThroughRides(i.sync, await library());
  const parsed = parseBackup(String(text));
  expect(parsed.ok && parsed.backup.rides.length).toBe(1);
});

it("979-S2 restoring a backup with a Ride the device lacks makes the Rides module hold it and push it", async () => {
  expect(mod).toBeDefined();
  const source = await rideIn(12);
  const parsed = parseBackup(
    String(await mod?.backupThroughRides(source.sync, await library())),
  );
  if (!parsed.ok) throw new Error(parsed.message);
  const api = recordsApi();
  const i = instance(api);
  await mod?.restoreThroughRides(parsed.backup, i.sync, await library());
  await vi.advanceTimersByTimeAsync(10);
  expect(await held(i)).toBe(1);
  i.sync.trigger();
  await vi.advanceTimersByTimeAsync(5000);
  expect(api.puts.length).toBeGreaterThan(0);
});

it("979-S3 restoring a backup with a Ride the Rider deleted does not bring it back", async () => {
  expect(mod).toBeDefined();
  const i = await rideIn(13);
  const parsed = parseBackup(
    String(await mod?.backupThroughRides(i.sync, await library())),
  );
  if (!parsed.ok) throw new Error(parsed.message);
  const [id] = await i.sync.rides.ids();
  await i.sync.delete(String(id));
  await mod?.restoreThroughRides(parsed.backup, i.sync, await library());
  await vi.advanceTimersByTimeAsync(10);
  expect(await i.sync.rides.ids()).toEqual([]);
  expect(await held(i)).toBe(0);
});
