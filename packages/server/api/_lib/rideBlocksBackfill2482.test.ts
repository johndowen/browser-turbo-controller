import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  memoryRideFileStore,
  Ride,
  simulatedTurbo,
} from "../../../core/src/index.js";
import type { Auth } from "./auth.js";
import type { Sql } from "./neonRideFiles.js";
import {
  handleRideRecords,
  type RideRecord,
  type RideRecordsDb,
} from "./rideRecords.js";
import type { RideResultsDb } from "./rideResults.js";
import type { RideBlobs } from "./rides.js";

const db = await import("./db.js").catch(() => undefined);

const auth: Auth = {
  verify: async (t) => (t === "a" ? { userId: "u1" } : null),
};
const T = Date.UTC(2026, 11, 1, 8);
const DAY = 86_400_000;
const S = {
  name: "Ramp",
  startedAt: T,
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
const BLOCKS = [
  { seconds: 10, fromPercent: 40, toPercent: 67 },
  { seconds: 5, fromPercent: 95, toPercent: 95 },
  { seconds: 5, fromPercent: 50, toPercent: 50 },
  { seconds: 5, fromPercent: 62, toPercent: 62 },
];

const rideLines = async (): Promise<string[]> => {
  const files = memoryRideFileStore();
  let now = T;
  const turbo = simulatedTurbo();
  const result = Ride.start({
    name: "Ramp",
    text: "-10s ramp 40-70%\n-5s 100%\n-5s 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: files.file("r1"),
    id: "r1",
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  turbo.setPower(80);
  result.ride.tick();
  const watts = [
    80, 86, 92, 98, 104, 110, 116, 122, 128, 134, 190, 190, 190, 190, 190, 100,
    100, 100, 100, 100, 120, 120, 130, 130, 120,
  ];
  for (const w of watts) {
    now += 1000;
    turbo.setPower(w);
    result.ride.tick();
  }
  result.ride.finish();
  return files.read("r1");
};

const row = (
  id: string,
  startedAt: number,
  summary: unknown,
  version: number,
  seq: number,
): RideRecord => ({
  id,
  startedAt,
  durationSeconds: 25,
  load: 5,
  source: "recorded",
  name: "Ramp",
  summary,
  version,
  deleted: false,
  pointer: `rides/u1/${id}.records.json.gz`,
  seq,
});

const world = (
  seed: RideRecord[],
  lines: Record<string, string[] | null | Error>,
) => {
  const rows = new Map(seed.map((r) => [r.id, r]));
  const asked: string[] = [];
  const stats = { adds: 0, asked };
  const seqMax = () =>
    Math.max(0, ...[...rows.values()].map((r) => r.seq ?? 0));
  const store: RideRecordsDb = {
    listRecords: async () => [...rows.values()],
    lastSeq: async () => seqMax(),
    listSyncKeys: async () =>
      [...rows.values()].map((r) => ({
        id: r.id,
        pointer: r.pointer,
        deleted: r.deleted,
        seq: r.seq ?? 0,
      })),
    listChanged: async (_u, since) =>
      [...rows.values()].filter((r) => (r.seq ?? 0) > since),
    getRecord: async (_u, id) => rows.get(id) ?? null,
    putRecord: async (_u, r) => void rows.set(r.id, r),
    listLackingBlocks: async (_u, limit) =>
      [...rows.values()]
        .filter(
          (r) =>
            !r.deleted &&
            typeof r.summary === "object" &&
            r.summary !== null &&
            !("blocks" in r.summary),
        )
        .sort((a, b) => b.startedAt - a.startedAt)
        .slice(0, limit)
        .map((r) => ({ id: r.id, version: r.version })),
    addBlocks: async (_u, id, version, blocks) => {
      stats.adds += 1;
      const r = rows.get(id);
      if (!r || r.version !== version) return false;
      rows.set(id, {
        ...r,
        summary: { ...Object(r.summary), blocks },
        version: r.version + 1,
        seq: seqMax() + 1,
      });
      return true;
    },
  };
  const results: RideResultsDb = {
    listResults: async () => [],
    hasResult: async () => false,
    putResult: async () => {},
    removeResult: async () => {},
    getLines: async (_u, id) => {
      stats.asked.push(id);
      const v = lines[id] ?? null;
      if (v instanceof Error) throw v;
      return v;
    },
  };
  const blobs: RideBlobs = {
    put: async () => {},
    get: async () => null,
    list: async () =>
      [...rows.values()].map((r) => ({ pathname: r.pointer, uploadedAt: 0 })),
    remove: async () => {},
  };
  const get = async (query: Record<string, string>) =>
    handleRideRecords(
      {
        method: "GET",
        authorization: "Bearer a",
        query,
        body: undefined,
        now: T,
      },
      { auth, db: store, blobs, results },
    );
  return { rows, stats, get };
};
const shown = (r: RideRecord) => ({
  id: r.id,
  startedAt: r.startedAt,
  durationSeconds: r.durationSeconds,
  load: r.load,
  source: r.source,
  name: r.name,
  summary: r.summary,
  version: r.version,
});

test("2482-S1 a list call gives blocks to Rides that have a recording, once each, and leaves slow ones", async () => {
  const L = await rideLines();
  const seed = [
    row("r1", T, S, 1, 1),
    row("r2", T - DAY, { ...S, name: "Gone" }, 3, 2),
    row("r3", T - 2 * DAY, S, 1, 3),
    row("r4", T - 3 * DAY, S, 1, 4),
    row("r5", T - 4 * DAY, S, 1, 5),
  ];
  const w = world(seed, {
    r1: L,
    r2: [],
    r3: new Error("timeout"),
    r4: null,
    r5: ['{"ts":1}'],
  });
  const first = await w.get({ since: "5" });
  assert.deepEqual(first, {
    status: 200,
    body: {
      rides: [
        shown(row("r1", T, { ...S, blocks: BLOCKS }, 2, 6)),
        shown(row("r2", T - DAY, { ...S, name: "Gone", blocks: [] }, 4, 7)),
        shown(row("r5", T - 4 * DAY, { ...S, blocks: [] }, 2, 8)),
      ],
      deleted: [],
      cursor: 8,
    },
  });
  assert.deepEqual(
    ["r1", "r2", "r5"].map((i) => w.rows.get(i)?.seq),
    [6, 7, 8],
  );
  assert.deepEqual(w.rows.get("r3"), seed[2]);
  assert.deepEqual(w.rows.get("r4"), seed[3]);
  assert.equal(w.stats.adds, 3);
  w.stats.asked.length = 0;
  const second = await w.get({ since: "8" });
  assert.deepEqual(second, {
    status: 200,
    body: { rides: [], deleted: [], cursor: 8 },
  });
  assert.deepEqual(w.stats.asked, ["r3", "r4"]);
  assert.equal(w.stats.adds, 3);
});

test("2482-S2 a list call fills at most 10 Rides and the next fills the rest", async () => {
  const seed = Array.from({ length: 12 }, (_, i) =>
    row(`g${i}`, T - i * DAY, S, 1, i + 1),
  );
  const lines: Record<string, string[]> = {};
  for (const r of seed) lines[r.id] = [];
  const w = world(seed, lines);
  const done = (i: number) =>
    shown(row(`g${i}`, T - i * DAY, { ...S, blocks: [] }, 2, 0));
  const first = await w.get({});
  assert.deepEqual(first, {
    status: 200,
    body: {
      rides: [
        ...Array.from({ length: 10 }, (_, i) => done(i)),
        shown(row("g10", T - 10 * DAY, S, 1, 11)),
        shown(row("g11", T - 11 * DAY, S, 1, 12)),
      ],
      cursor: 22,
    },
  });
  assert.equal(w.stats.asked.length, 10);
  const second = await w.get({});
  assert.deepEqual(second, {
    status: 200,
    body: {
      rides: Array.from({ length: 12 }, (_, i) => done(i)),
      cursor: 24,
    },
  });
});

test("2482-S3 the Neon store lists Rides lacking blocks and adds them only to an unchanged row", async () => {
  const pg = new PGlite();
  const sql: Sql = async (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    return (await pg.query<Record<string, unknown>>(text, values)).rows;
  };
  const rides = db?.neonRideRecordsDb("postgres://none", sql);
  await rides?.listRecords("u1");
  const put = async (
    u: string,
    id: string,
    at: number,
    version: number,
    deleted: boolean,
    seq: number,
    summary: string | null,
  ) =>
    pg.query(
      `insert into rider_ride_records (user_id, id, started_at, duration_seconds, load, source, name, pointer, version, deleted, seq, summary)
       values ($1, $2, $3, 25, 5, 'recorded', $2, 'p', $4, $5, $6, $7::jsonb)`,
      [u, id, at, version, deleted, seq, summary],
    );
  await put(
    "u1",
    "a",
    3000,
    2,
    false,
    7,
    '{"name":"A","averagePower":110.50,"powerGraph":[{"zone":1,"percentOfFtp":55}]}',
  );
  await put("u1", "b", 2000, 1, false, 3, '{"name":"B","blocks":[]}');
  await put("u1", "c", 1000, 1, false, 2, null);
  await put("u1", "d", 4000, 1, true, 1, '{"name":"D"}');
  await put("u1", "f", 500, 4, false, 5, '{"name":"F"}');
  await put("u2", "e", 5000, 1, false, 9, '{"name":"E"}');
  assert.deepEqual(await rides?.listLackingBlocks?.("u1", 10), [
    { id: "a", version: 2 },
    { id: "f", version: 4 },
  ]);
  assert.deepEqual(await rides?.listLackingBlocks?.("u1", 1), [
    { id: "a", version: 2 },
  ]);
  await pg.query(
    `update rider_ride_records set summary = jsonb_set(summary, '{name}', '"A2"'), version = 3, seq = 8 where user_id = 'u1' and id = 'a'`,
  );
  const one = [{ seconds: 10, fromPercent: 40, toPercent: 67 }];
  const answers = [
    await rides?.addBlocks?.("u1", "a", 2, one),
    await rides?.addBlocks?.("u1", "a", 3, one),
    await rides?.addBlocks?.("u1", "a", 4, []),
    await rides?.addBlocks?.("u1", "b", 1, []),
    await rides?.addBlocks?.("u1", "c", 1, []),
    await rides?.addBlocks?.("u1", "d", 1, []),
  ];
  assert.deepEqual(answers, [false, true, false, false, false, false]);
  const out = await pg.query(
    "select id, summary::text as s, version, seq from rider_ride_records order by user_id, id",
  );
  assert.deepEqual(out.rows, [
    {
      id: "a",
      s: '{"name": "A2", "blocks": [{"seconds": 10, "toPercent": 67, "fromPercent": 40}], "powerGraph": [{"zone": 1, "percentOfFtp": 55}], "averagePower": 110.50}',
      version: 4,
      seq: 9,
    },
    { id: "b", s: '{"name": "B", "blocks": []}', version: 1, seq: 3 },
    { id: "c", s: null, version: 1, seq: 2 },
    { id: "d", s: '{"name": "D"}', version: 1, seq: 1 },
    { id: "f", s: '{"name": "F"}', version: 4, seq: 5 },
    { id: "e", s: '{"name": "E"}', version: 1, seq: 9 },
  ]);
});
