import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  analyseRide,
  memoryRideFileStore,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "@turbo/core";
import type { Auth } from "./auth.js";
import { neonRideResultsDb } from "./db.js";
import type { Sql } from "./neonRideFiles.js";
import {
  handleRideRecords,
  type RideRecord,
  type RideRecordsDb,
} from "./rideRecords.js";
import type { RideResult } from "./rideResults.js";
import type { RideBlobs } from "./rides.js";

const auth: Auth = {
  verify: async (t) => (t === "a" ? { userId: "u1" } : null),
};
const NOW = 1_800_000_000_000;

const rode = async (id: string, minutes: number) => {
  const files = memoryRideFileStore();
  let now = 1_700_000_000_000;
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "Steady",
    text: `Work\n-${minutes}m 100%`,
    ftp: 250,
    turbo,
    heartRateStrap: simulatedHeartRateStrap(140),
    clock: { now: () => now },
    file: files.file(id),
    id,
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  for (let i = 0; i < minutes * 60; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
  return files.read(id);
};

const world = () => {
  const pg = new PGlite();
  const returned: Record<string, unknown>[][] = [];
  const sql: Sql = async (strings, ...values) => {
    let text = strings[0] ?? "";
    for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
    const rows = (await pg.query<Record<string, unknown>>(text, values)).rows;
    returned.push(rows);
    return rows;
  };
  const rows = new Map<string, RideRecord>();
  const files = new Map<string, Uint8Array>();
  const db: RideRecordsDb = {
    listRecords: async (u) =>
      [...rows].filter(([k]) => k.startsWith(`${u}/`)).map(([, v]) => v),
    getRecord: async (u, id) => rows.get(`${u}/${id}`) ?? null,
    putRecord: async (u, row) => {
      rows.set(`${u}/${row.id}`, row);
    },
  };
  const blobs: RideBlobs = {
    put: async (p, d) => {
      files.set(p, d);
    },
    get: async (p) => files.get(p) ?? null,
    list: async () =>
      [...files.keys()].map((pathname) => ({ pathname, uploadedAt: 0 })),
    remove: async (ps) => {
      for (const p of ps) files.delete(p);
    },
  };
  const results = neonRideResultsDb("postgres://none", sql);
  const call = (
    method: string,
    query: Record<string, string>,
    body?: unknown,
  ) =>
    handleRideRecords(
      { method, authorization: "Bearer a", query, body, now: NOW },
      { auth, db, blobs, results },
    );
  const save = (lines: readonly string[]) =>
    call(
      "PUT",
      {},
      {
        id: "r1",
        startedAt: 1_700_000_000_000,
        durationSeconds: 1200,
        load: 50,
        source: "recorded",
        name: "Steady",
        lines,
      },
    );
  const open = async (ride = "r1") => {
    returned.length = 0;
    const r = await call("GET", { ride });
    return { body: JSON.parse(JSON.stringify(r.body)), rows: returned.flat() };
  };
  const putNoPower = async () => {
    rows.set("u1/hr", {
      id: "hr",
      name: "HR",
      startedAt: 1_700_000_000_000,
      durationSeconds: 2,
      load: 0,
      source: "recorded",
      deleted: false,
      version: 1,
      pointer: "p",
    } satisfies RideRecord);
    await results.putResult("u1", {
      id: "hr",
      startedAt: 1_700_000_000_000,
      outdoor: false,
      hasPower: false,
      bests: [],
      samples: [
        { second: 0, power: null, heartRate: 120, cadence: null, speed: null },
        { second: 1, power: null, heartRate: 125, cadence: null, speed: null },
      ],
      powerBands: {},
      heartRateBands: {},
    } satisfies RideResult);
  };
  return { save, open, putNoPower, results };
};
const has = (rows: Record<string, unknown>[], key: string) =>
  rows.filter((r) => key in r).length;

test("1619-S1 a saved Ride's first open reads its stored analysis and no lines", async () => {
  const w = world();
  const lines = await rode("r1", 20);
  assert.equal((await w.save(lines)).status, 200);
  const o = await w.open();
  assert.deepEqual(
    o.body,
    JSON.parse(
      JSON.stringify({ analysis: analyseRide(lines), hasPower: true }),
    ),
  );
  for (const k of ["lines", "samples", "drift"])
    assert.equal(has(o.rows, k), 0, k);
});

test("1619-S2 saving a Ride again replaces its stored analysis", async () => {
  const w = world();
  await w.save(await rode("r1", 20));
  await w.open();
  const newLines = await rode("r1", 10);
  await w.save(newLines);
  const o = await w.open();
  assert.deepEqual(
    o.body,
    JSON.parse(
      JSON.stringify({ analysis: analyseRide(newLines), hasPower: true }),
    ),
  );
  assert.equal(has(o.rows, "lines"), 0);
});

const noPowerWorld = async () => {
  const w = world();
  await w.putNoPower();
  return w;
};

test("1665-S1 a Ride without power keeps its analysis from the first open", async () => {
  const w = await noPowerWorld();
  const a = await w.open("hr");
  const b = await w.open("hr");
  assert.deepEqual(a.body, b.body);
  assert.equal(a.body.hasPower, false);
  assert.deepEqual(a.body.analysis.chart.heartRate, [120, 125]);
  for (const k of ["samples", "lines", "drift"])
    assert.equal(has(b.rows, k), 0, k);
});

test("1665-S2 the stored analysis of a Ride without power is the first open's", async () => {
  const w = await noPowerWorld();
  const a = await w.open("hr");
  const got = await w.results.getAnalysis?.("u1", "hr");
  assert.equal(got?.hasPower, false);
  assert.deepEqual(JSON.parse(JSON.stringify(got?.analysis)), a.body.analysis);
});

test("2141-S5 a stored analysis with power and no cadence is rebuilt once from the lines", async () => {
  const w = world();
  const lines = await rode("r1", 20);
  await w.save(lines);
  const held = await w.results.getAnalysis?.("u1", "r1");
  const old = analyseRide(lines);
  const { cadence: _dropped, ...chart } = old.chart;
  await w.results.putAnalysis?.("u1", "r1", { ...old, chart });
  assert.equal(
    (await w.results.getAnalysis?.("u1", "r1"))?.hasPower,
    held?.hasPower,
  );
  const first = await w.open();
  const expected = JSON.parse(JSON.stringify(analyseRide(lines)));
  assert.ok(Array.isArray(expected.chart.cadence));
  assert.ok(Array.isArray(first.body.analysis?.chart?.cadence));
  assert.deepEqual(first.body, { analysis: expected, hasPower: true });
  const stored = await w.results.getAnalysis?.("u1", "r1");
  assert.deepEqual(JSON.parse(JSON.stringify(stored?.analysis)), expected);
  const second = await w.open();
  assert.equal(has(second.rows, "lines"), 0);
});

test("2141-S5 a stored analysis of a Ride without power is served as it is", async () => {
  const w = await noPowerWorld();
  const first = await w.open("hr");
  const a = await w.open("hr");
  assert.deepEqual(a.body, first.body);
  assert.equal(a.body.hasPower, false);
  assert.equal(has(a.rows, "lines"), 0);
  assert.equal(has(a.rows, "samples"), 0);
});
