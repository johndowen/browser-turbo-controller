// biome-ignore-all lint/suspicious/noFocusedTests: false positive: `fit` is the FIT file test helper, not a focused test
import "fake-indexeddb/auto";
import {
  importedServerId,
  importFit,
  memoryDeviceStore,
  memoryRideFileStore,
  outdoorRideId,
  type RideUpload,
} from "@turbo/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthClient } from "./auth.js";
import { indexedDbDeviceStore } from "./deviceStore.js";
import {
  httpRecordsClient,
  importFitThroughRides,
  startRidesSync,
} from "./ridesSync.js";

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
  positions?: readonly (readonly [number, number])[],
): Uint8Array {
  const START = BASE + offset;
  const semi = (deg: number) => le(Math.round((deg * 2 ** 31) / 180) >>> 0, 4);
  const body: number[] = [];
  body.push(0x40, 0, 0, 0, 0, 3, 0, 1, 0x00, 3, 4, 0x8c, 4, 4, 0x86);
  body.push(0, 4, ...le(serial, 4), ...le(START, 4));
  body.push(
    0x41,
    0,
    0,
    20,
    0,
    positions ? 6 : 4,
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
    ...(positions ? [0, 4, 0x85, 1, 4, 0x85] : []),
  );
  for (let t = 0; t < seconds; t++)
    body.push(
      1,
      ...le(START + t, 4),
      130,
      ...le(t * 5 * 100, 4),
      ...le(power, 2),
      ...(positions
        ? [
            ...semi(positions[t % positions.length]?.[0] ?? 0),
            ...semi(positions[t % positions.length]?.[1] ?? 0),
          ]
        : []),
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

it("977-S1 an imported FIT file is held by the Rides module and pushed at the next sync", async () => {
  const api = recordsApi();
  const i = instance(api);
  const results = await importFitThroughRides(
    [{ name: "a.fit", bytes: fit(1, 600) }],
    THRESHOLDS,
    i.sync.rides,
  );
  expect(results.map((r) => r.status)).toEqual(["imported"]);
  await vi.advanceTimersByTimeAsync(10);
  expect(api.puts).toHaveLength(1);
  i.sync.trigger();
  await vi.advanceTimersByTimeAsync(5000);
  expect(api.puts).toHaveLength(1);
});

it("977-S2 an outdoor Ride saved on the Rides screens' store is held by the Rides module and pushed at the next sync", async () => {
  const api = recordsApi();
  const i = instance(api);
  const other = instance(recordsApi());
  await importFitThroughRides(
    [{ name: "a.fit", bytes: fit(2, 600) }],
    THRESHOLDS,
    other.sync.rides,
  );
  const [id] = await other.sync.rides.ids();
  const lines = await other.sync.rides.read(String(id));
  const file = i.sync.rides.file(String(id));
  for (const line of lines) file.append(line);
  await vi.advanceTimersByTimeAsync(10);
  expect(api.puts).toHaveLength(1);
  i.sync.trigger();
  await vi.advanceTimersByTimeAsync(5000);
  expect(api.puts).toHaveLength(1);
});

it("977-S3 a deleted Ride imported again is reported as deleted and not brought back", async () => {
  const api = recordsApi();
  const i = instance(api);
  const files = [{ name: "a.fit", bytes: fit(3, 600) }];
  await importFitThroughRides(files, THRESHOLDS, i.sync.rides);
  await vi.advanceTimersByTimeAsync(10);
  const [id] = await i.sync.rides.ids();
  await i.sync.delete(String(id));
  const again = await importFitThroughRides(files, THRESHOLDS, i.sync.rides);
  await vi.advanceTimersByTimeAsync(10);
  expect(again.map((r) => r.status)).toEqual(["recorded"]);
  expect(again[0]).toMatchObject({
    message: "Deleted earlier, so it was not brought back",
  });
  expect(await i.sync.rides.ids()).toEqual([]);
  expect(await held(i)).toBe(0);
});

it("1785-S2 an outdoor Ride waiting under its account id is the only Ride sent, from the IndexedDB device store", async () => {
  vi.useRealTimers();
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
  const api = recordsApi();
  const source = instance(recordsApi());
  await importFitThroughRides(
    [{ name: "a.fit", bytes: fit(5, 600) }],
    THRESHOLDS,
    source.sync.rides,
  );
  const [made] = await source.sync.rides.ids();
  const lines = await source.sync.rides.read(String(made));
  const store = memoryRideFileStore();
  for (const id of ["outdoor:x", "old"]) {
    const file = store.file(id);
    for (const line of lines) file.append(line);
  }
  const device = await indexedDbDeviceStore<RideUpload>("s2-1785");
  await device.outbox.save("rides.sendQueue", [
    { id: importedServerId("outdoor:x"), failures: 1, lastTriedAt: 0 },
  ]);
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
  sync.trigger(true);
  for (let i = 0; i < 20; i++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
    await vi.advanceTimersByTimeAsync(500);
  }
  expect([...api.puts].sort()).toEqual(
    [importedServerId("outdoor:x"), "old"].sort(),
  );
});

it("2198-S3 addRoute posts the line and maps the answers", async () => {
  const make = (status: number, body: unknown) => {
    const seen: [RequestInfo | URL, RequestInit | undefined][] = [];
    const fetcher: typeof fetch = async (url, init) => {
      seen.push([url, init]);
      return new Response(JSON.stringify(body), { status });
    };
    return { seen, client: httpRecordsClient("tok", fetcher) };
  };
  const ok = make(200, { added: true, version: 2 });
  expect(typeof ok.client.addRoute).toBe("function");
  expect(await ok.client.addRoute?.("abc", "L")).toBe("added");
  expect(ok.seen).toEqual([
    [
      "/api/records-rides?route=abc",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer tok",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ line: "L" }),
      },
    ],
  ]);
  expect(await make(200, { added: false }).client.addRoute?.("a", "L")).toBe(
    "held",
  );
  expect(await make(404, {}).client.addRoute?.("a", "L")).toBe("absent");
  const msg = "The route could not reach your account. Try again later.";
  await expect(make(503, {}).client.addRoute?.("a", "L")).rejects.toThrow(msg);
  const down = httpRecordsClient("tok", async () => {
    throw new Error("x");
  });
  await expect(down.addRoute?.("a", "L")).rejects.toThrow(msg);
});

it("2198-S3 importing through the Rides module asks the account about a Ride it does not hold", async () => {
  const bytes = fit(5, 600);
  const parsed = importFit(bytes, THRESHOLDS);
  if (!parsed.ok) throw new Error("fit");
  const wire = importedServerId(outdoorRideId(parsed.ride));
  const positions: [number, number][] = [
    [51.5, -0.1],
    [51.50001, -0.10002],
    [51.50002, -0.10004],
  ];
  const posBytes = fit(6, 600, 200, 0, positions);
  const parsed6 = importFit(posBytes, THRESHOLDS);
  if (!parsed6.ok) throw new Error("fit6");
  const wire6 = importedServerId(outdoorRideId(parsed6.ride));
  const posts: string[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    if (init?.method === "POST") {
      posts.push(String(url));
      return json({ added: true, version: 2 });
    }
    const u = new URL(String(url), "http://x");
    if (u.searchParams.has("stored") || u.searchParams.has("ride"))
      return json({}, 404);
    return json({
      rides: [
        {
          id: wire,
          startedAt: parsed.ride.startedAt,
          durationSeconds: 600,
          load: null,
          source: "fit",
          name: "Morning loop",
          version: 1,
        },
        {
          id: wire6,
          startedAt: parsed6.ride.startedAt,
          durationSeconds: 600,
          load: null,
          source: "fit",
          name: "Morning loop",
          version: 1,
        },
      ],
      deleted: [],
      cursor: 1,
    });
  };
  const store = memoryRideFileStore();
  const sync = startRidesSync({
    store,
    device: memoryDeviceStore<RideUpload>(),
    load: async () => auth,
    fetcher,
    onApplied: () => {},
    enabled: () => true,
    signInWaitMs: () => 1000,
    timeoutMs: 10_000,
  });
  sync.trigger();
  await vi.advanceTimersByTimeAsync(5000);
  expect(
    await importFitThroughRides(
      [{ name: "a.fit", bytes }],
      THRESHOLDS,
      sync.rides,
    ),
  ).toEqual([
    { name: "a.fit", status: "duplicate", message: "Already imported" },
  ]);
  expect(await sync.rides.ids()).toEqual([]);
  expect(posts).toEqual([]);
  expect(
    await importFitThroughRides(
      [{ name: "a.fit", bytes: posBytes }],
      THRESHOLDS,
      sync.rides,
    ),
  ).toEqual([{ name: "a.fit", status: "route-added" }]);
  expect(await sync.rides.ids()).toEqual([]);
  expect(posts).toEqual([`/api/records-rides?route=${wire6}`]);
});

it("2391-S3 a FIT file already on the account from another device is Already in the app", async () => {
  const api = recordsApi();
  const upload: RideUpload = {
    id: "other-1",
    startedAt: Date.UTC(2026, 10, 1, 8),
    durationSeconds: 600,
    load: null,
    source: "power",
    name: "Other device",
    lines: [],
  };
  await api.fetcher("/api/records-rides", {
    method: "PUT",
    body: JSON.stringify(upload),
  });
  const i = instance(api);
  const results = await importFitThroughRides(
    [{ name: "a.fit", bytes: fit(1, 600) }],
    THRESHOLDS,
    i.sync.rides,
  );
  expect(results).toEqual([
    { name: "a.fit", status: "recorded", message: "Already in the app" },
  ]);
  expect(await i.sync.rides.ids()).toEqual([]);
  await vi.advanceTimersByTimeAsync(10);
  expect(api.puts).toEqual(["other-1"]);
});

it("2397-S1 a FIT import gives up when the account does not answer the list of Rides in time", async () => {
  const api = recordsApi();
  const hung: typeof fetch = (input, init) => {
    const url = typeof input === "string" ? input : String(input);
    return (init?.method ?? "GET") === "GET" && url === "/api/records-rides"
      ? new Promise<Response>(() => {})
      : api.fetcher(input, init);
  };
  const i = instance({ ...api, fetcher: hung });
  const started = importFitThroughRides(
    [{ name: "a.fit", bytes: fit(1, 600) }],
    THRESHOLDS,
    i.sync.rides,
  );
  await vi.advanceTimersByTimeAsync(10_000);
  expect(await Promise.race([started, Promise.resolve("pending")])).toEqual([
    {
      name: "a.fit",
      status: "failed",
      message:
        "Could not read the Rides on your account, so nothing was brought in. Check your connection and try again.",
    },
  ]);
  expect(await i.sync.rides.ids()).toEqual([]);
});
