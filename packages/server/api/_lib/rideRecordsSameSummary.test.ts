import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import {
  createDataEngine,
  memoryDeviceStore,
} from "../../../core/src/dataEngine.js";
import {
  memoryRideFileStore,
  Ride,
  simulatedTurbo,
} from "../../../core/src/index.js";
import type { Auth } from "./auth.js";
import { rideTools } from "./mcpRides.js";
import {
  handleRideRecords,
  type RideRecord,
  type RideRecordsDb,
} from "./rideRecords.js";
import type { RideBlobs } from "./rides.js";
import { CONTRACT_NOW } from "./testClock.js";

const mod = await import(
  "../../../core/src/recordsRideAdapter.js" as string
).catch(() => undefined);

const auth: Auth = {
  verify: async (t) => (t === "a" ? { userId: "u1" } : null),
};
const reorder = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(reorder)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>)
            .reverse()
            .map(([k, x]) => [k, reorder(x)]),
        )
      : v;

const account = () => {
  const rows = new Map<string, RideRecord>();
  const files = new Map<string, Uint8Array>();
  const stats = { puts: 0, seq: 0 };
  const db: RideRecordsDb = {
    listRecords: async () =>
      [...rows.values()].map((r) => ({ ...r, summary: reorder(r.summary) })),
    getRecord: async (_u, id) => {
      const r = rows.get(id);
      return r ? { ...r, summary: reorder(r.summary) } : null;
    },
    putRecord: async (_u, row) => {
      stats.puts += 1;
      rows.set(row.id, row);
    },
  };
  const blobs: RideBlobs = {
    put: async (p, d) => void files.set(p, d),
    get: async (p) => files.get(p) ?? null,
    list: async () => [],
    remove: async (ps) => {
      for (const p of ps) files.delete(p);
    },
  };
  const call = async (method: string, body?: unknown, id?: string) =>
    (await handleRideRecords(
      {
        method,
        authorization: "Bearer a",
        query: { id },
        body,
        now: CONTRACT_NOW,
      },
      { auth, db, blobs },
    )) as { status: number; body: Record<string, unknown> };
  return { call, stats, rows };
};

const summary = {
  name: "Morning",
  startedAt: CONTRACT_NOW - 1000,
  durationSeconds: 60,
  load: 40,
  loadSource: "power",
  plannedLoad: null,
  outdoor: false,
  averagePower: 150,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [{ percentOfFtp: 80, zone: 3 }],
};
const ride = {
  id: "r1",
  startedAt: CONTRACT_NOW - 1000,
  durationSeconds: 60,
  load: 40,
  source: "recorded",
  name: "Morning",
  lines: ['{"t":1}'],
  summary,
};

test("1060-S1 the same Ride pushed again with keys handed back in another order saves no new version", async () => {
  const { call, stats } = account();
  const first = await call("PUT", ride);
  const putsBefore = stats.puts;
  const again = await call("PUT", ride);
  assert.equal(again.body.version, first.body.version);
  assert.equal(stats.puts, putsBefore);
});

test("1060-S2 the same Ride pushed again with one summary figure changed saves a new version", async () => {
  const { call } = account();
  const first = await call("PUT", ride);
  const same = await call("PUT", ride);
  const again = await call("PUT", {
    ...ride,
    summary: { ...summary, averagePower: 151 },
  });
  assert.equal(same.body.version, first.body.version);
  assert.equal(again.body.version, (first.body.version as number) + 1);
});

test("1060-S3 a device whose Rides have summaries in the account pushes no Ride on a second sync", async () => {
  assert.ok(mod?.recordsRideAdapter, "the records adapter module exists");
  const { call, stats } = account();
  await call("PUT", ride);
  const putsBefore = stats.puts;
  const client = {
    list: async () => (await call("GET")).body.rides as never,
    download: async (id: string) => {
      const r = await call("GET", undefined, id);
      return r.status === 404 ? null : (r.body.lines as string[]);
    },
    upload: async (r: unknown) => {
      const res = await call("PUT", r);
      return res.status >= 400 ? null : (res.body.version as number);
    },
    remove: async (id: string) => void (await call("DELETE", undefined, id)),
  };
  const adapter = mod.recordsRideAdapter(client);
  const pushes: string[] = [];
  const engine = createDataEngine<typeof ride>(
    { name: "rides", keyOf: (r) => r.id },
    memoryDeviceStore<typeof ride>(),
    {
      ...adapter,
      push: async (k: string, rs: readonly (typeof ride)[]) => {
        for (const r of rs) pushes.push(r.id);
        return adapter.push(k, rs);
      },
    },
  );
  await engine.save(ride);
  await engine.sync();
  await engine.sync();
  await engine.sync();
  assert.equal(stats.puts, putsBefore);
});

test("2348-S3 a Ride is stored with its metres climbed, and a bad figure is refused", async () => {
  const stored = (a: ReturnType<typeof account>): Record<string, unknown> =>
    Object(a.rows.get("r1")?.summary);
  const a = account();
  const ok = await a.call("PUT", {
    ...ride,
    summary: { ...summary, outdoor: true, climbMeters: 640 },
  });
  assert.equal(ok.status, 200);
  assert.equal(stored(a).climbMeters, 640);
  for (const climbMeters of [-1, "640"]) {
    const b = account();
    const bad = await b.call("PUT", {
      ...ride,
      summary: { ...summary, outdoor: true, climbMeters },
    });
    assert.equal(bad.status, 400);
    assert.equal(b.rows.size, 0);
  }
  const c = account();
  await c.call("PUT", ride);
  assert.equal("climbMeters" in stored(c), false);
});

const T2480 = Date.UTC(2026, 11, 1, 8);
const lines2480 = (() => {
  const store = memoryRideFileStore();
  let now = T2480;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    id: "r1",
    name: "Ramp",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    text: "-10s ramp 40-70%\n-5s 100%\n-5s 50%",
    clock: { now: () => now },
    file: store.file("r1"),
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  turbo.setPower(80);
  started.ride.tick();
  const ps = [
    80, 86, 92, 98, 104, 110, 116, 122, 128, 134, 190, 190, 190, 190, 190, 100,
    100, 100, 100, 100, 120, 120, 130, 130, 120,
  ];
  for (const w of ps) {
    now += 1000;
    turbo.setPower(w);
    started.ride.tick();
  }
  started.ride.finish();
  return store.read("r1");
})();
const S2480 = {
  name: "Ramp",
  startedAt: T2480,
  durationSeconds: 25,
  load: 5,
  loadSource: "power",
  plannedLoad: 4,
  outdoor: false,
  averagePower: 110,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [{ percentOfFtp: 55, zone: 1 }],
};
const blocks2480 = [
  { seconds: 10, fromPercent: 40, toPercent: 67 },
  { seconds: 5, fromPercent: 95, toPercent: 95 },
  { seconds: 5, fromPercent: 50, toPercent: 50 },
  { seconds: 5, fromPercent: 62, toPercent: 62 },
];
const body2480 = async (over: Record<string, unknown> = {}) => ({
  id: "r1",
  startedAt: T2480,
  durationSeconds: 25,
  load: 5,
  source: "recorded",
  name: "Ramp",
  lines: await lines2480,
  summary: S2480,
  ...over,
});
const put2480 = (
  rows: Map<string, RideRecord>,
  files: Map<string, Uint8Array>,
  body: unknown,
  puts?: { n: number },
) => {
  const db: RideRecordsDb = {
    listRecords: async () => [...rows.values()],
    getRecord: async (_u, id) => rows.get(id) ?? null,
    putRecord: async (_u, row) => {
      if (puts) puts.n += 1;
      rows.set(row.id, row);
    },
  };
  const blobs: RideBlobs = {
    put: async (p, d) => void files.set(p, d),
    get: async (p) => files.get(p) ?? null,
    list: async () => [],
    remove: async () => undefined,
  };
  return handleRideRecords(
    {
      method: "PUT",
      authorization: "Bearer a",
      query: {},
      body,
      now: T2480 + 3_600_000,
    },
    { auth, db, blobs },
  );
};

test("2480-S1 an uploaded indoor Ride keeps its blocks in the summary and the AI answers carry none", async () => {
  const rows = new Map<string, RideRecord>();
  const reply = await put2480(rows, new Map(), await body2480());
  assert.deepEqual(reply, { status: 200, body: { ok: true, version: 1 } });
  assert.deepEqual(rows.get("r1")?.summary, {
    ...S2480,
    blocks: blocks2480,
  });
  const tools = rideTools({
    listRange: async () => [...rows.values()],
    getRecord: async (_u, id) => rows.get(id) ?? null,
  });
  const run = (n: string, a: Record<string, unknown>) =>
    tools.find((t) => t.name === n)?.run({ userId: "u1" }, a);
  const got = await run("get_ride_summary", { id: "r1" });
  const list = await run("list_rides", {
    from: "2026-12-01",
    to: "2026-12-01",
  });
  assert.deepEqual(got, {
    ok: true,
    value: {
      id: "r1",
      name: "Ramp",
      startedAt: "2026-12-01T08:00:00.000Z",
      durationSeconds: 25,
      load: 5,
      outdoor: false,
      distanceMeters: null,
      averageSpeedKmPerHour: null,
      caloriesKcalEstimate: 3,
      climbMeters: null,
      averagePower: 110,
      averageHeartRate: null,
      powerGraph: [{ percentOfFtp: 55, zone: 1 }],
    },
  });
  assert.deepEqual(list, {
    ok: true,
    value: {
      rides: [
        {
          id: "r1",
          name: "Ramp",
          startedAt: "2026-12-01T08:00:00.000Z",
          durationSeconds: 25,
          load: 5,
          outdoor: false,
          distanceMeters: null,
          averageSpeedKmPerHour: null,
          caloriesKcalEstimate: 3,
          climbMeters: null,
        },
      ],
      next: null,
    },
  });
});

test("2480-S2 bad blocks are refused, the device's blocks are never kept", async () => {
  const one = { seconds: 1, fromPercent: 50, toPercent: 50 };
  const bad: unknown[] = [
    Array.from({ length: 401 }, () => one),
    "blocks",
    [{ ...one, seconds: 0 }],
    [{ ...one, fromPercent: "50" }],
    [{ seconds: 1, fromPercent: 50 }],
  ];
  for (const x of bad) {
    const rows = new Map<string, RideRecord>();
    const reply = await put2480(
      rows,
      new Map(),
      await body2480({ lines: ['{"ts":1}'], summary: { ...S2480, blocks: x } }),
    );
    assert.deepEqual(reply, { status: 400, body: { error: "Bad Ride." } });
    assert.equal(rows.size, 0);
  }
  const rows = new Map<string, RideRecord>();
  const ok = await put2480(
    rows,
    new Map(),
    await body2480({
      lines: ['{"ts":1}'],
      summary: { ...S2480, blocks: Array.from({ length: 400 }, () => one) },
    }),
  );
  assert.deepEqual(ok, { status: 200, body: { ok: true, version: 1 } });
  assert.deepEqual(rows.get("r1")?.summary, S2480);
  const rows2 = new Map<string, RideRecord>();
  await put2480(
    rows2,
    new Map(),
    await body2480({ summary: { ...S2480, blocks: [one] } }),
  );
  assert.deepEqual(rows2.get("r1")?.summary, { ...S2480, blocks: blocks2480 });
});

test("2480-S3 a Ride stored without blocks gets them on the next push, once", async () => {
  const pointer = "rides/u1/r1.records.json.gz";
  const rows = new Map<string, RideRecord>([
    [
      "r1",
      {
        id: "r1",
        startedAt: T2480,
        durationSeconds: 25,
        load: 5,
        source: "recorded",
        name: "Ramp",
        summary: S2480,
        version: 1,
        deleted: false,
        pointer,
        seq: 1,
      },
    ],
  ]);
  const files = new Map<string, Uint8Array>([
    [pointer, gzipSync(JSON.stringify(await lines2480))],
  ]);
  const puts = { n: 0 };
  const second = await put2480(rows, files, await body2480(), puts);
  assert.deepEqual(second, { status: 200, body: { ok: true, version: 2 } });
  assert.equal(puts.n, 1);
  assert.deepEqual(rows.get("r1"), {
    id: "r1",
    startedAt: T2480,
    durationSeconds: 25,
    load: 5,
    source: "recorded",
    name: "Ramp",
    summary: { ...S2480, blocks: blocks2480 },
    version: 2,
    deleted: false,
    pointer,
    seq: 2,
  });
  const third = await put2480(rows, files, await body2480(), puts);
  assert.deepEqual(third, { status: 200, body: { ok: true, version: 2 } });
  assert.equal(puts.n, 1);
});
