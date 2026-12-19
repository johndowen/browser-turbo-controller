import assert from "node:assert/strict";
import { test } from "node:test";
import {
  analyseRide,
  memoryRideFileStore,
  Ride,
  simulatedTurbo,
} from "@turbo/core";
import type { Auth } from "./auth.js";
import {
  handleRideRecords,
  type RideRecord,
  type RideRecordsDb,
} from "./rideRecords.js";
import type { RideResult, RideResultsDb } from "./rideResults.js";
import type { RideBlobs } from "./rides.js";

const auth: Auth = {
  verify: async (t) =>
    t === "a" ? { userId: "u1" } : t === "b" ? { userId: "u2" } : null,
};
const NOW = 1_000_000_000_000;

const world = () => {
  const rows = new Map<string, RideRecord>();
  const files = new Map<string, Uint8Array>();
  const results = new Map<string, RideResult>();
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
    list: async () => [],
    remove: async (ps) => {
      for (const p of ps) files.delete(p);
    },
  };
  const resultsDb: RideResultsDb = {
    listResults: async (u) =>
      [...results].filter(([k]) => k.startsWith(`${u}/`)).map(([, v]) => v),
    hasResult: async (u, id) => results.has(`${u}/${id}`),
    putResult: async (u, r) => {
      results.set(`${u}/${r.id}`, r);
    },
    removeResult: async (u, id) => {
      results.delete(`${u}/${id}`);
    },
  };
  return { db, blobs, resultsDb };
};
type World = ReturnType<typeof world>;

const call = (
  w: World,
  method: string,
  token: string,
  query: Record<string, string>,
  body?: unknown,
) =>
  handleRideRecords(
    { method, authorization: `Bearer ${token}`, query, body, now: NOW },
    { auth, db: w.db, blobs: w.blobs, results: w.resultsDb },
  );

const ridden = () => {
  let now = 1_700_000_000_000;
  const file = memoryRideFileStore().file("x");
  const turbo = simulatedTurbo();
  const started = Ride.start({
    name: "Steady one",
    text: "Warm\n-2m 50%\nWork\n-3m 100%",
    ftp: 250,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file,
  });
  if (!started.ok) throw new Error(started.message);
  turbo.setPedalling(true);
  turbo.setPower(180);
  for (let i = 0; i < 300; i++) {
    now += 1000;
    started.ride.tick();
  }
  started.ride.finish();
  return file.lines();
};
const upload = (w: World, id: string, lines: readonly string[]) =>
  call(
    w,
    "PUT",
    "a",
    {},
    {
      id,
      startedAt: NOW - 86_400_000,
      durationSeconds: 300,
      load: 10,
      source: "recorded",
      name: id,
      lines,
    },
  );

test("1403-S1 one account request gives the Ride's analysis; another Rider's or a deleted Ride is not found", async () => {
  const w = world();
  const lines = ridden();
  assert.equal((await upload(w, "up", lines)).status, 200);
  const r = await call(w, "GET", "a", { ride: "up" });
  assert.equal(r.status, 200);
  const got: {
    analysis: unknown;
    hasPower: boolean;
  } = JSON.parse(JSON.stringify(r.body));
  assert.equal(got.hasPower, true);
  assert.deepEqual(
    got.analysis,
    JSON.parse(JSON.stringify(analyseRide(lines))),
  );
  const other = await call(w, "GET", "b", { ride: "up" });
  assert.equal(other.status, 404);
  assert.equal(JSON.stringify(other.body).includes("Steady"), false);
  await call(w, "DELETE", "a", { id: "up" });
  assert.equal((await call(w, "GET", "a", { ride: "up" })).status, 404);
});

test("1403-S3 a Ride whose stored result has no power says so and keeps its heart-rate samples", async () => {
  const w = world();
  assert.equal((await upload(w, "hr", ridden())).status, 200);
  await w.resultsDb.putResult("u1", {
    id: "hr",
    startedAt: NOW - 86_400_000,
    outdoor: false,
    hasPower: false,
    bests: [],
    samples: [
      { second: 0, power: null, heartRate: 120, cadence: null, speed: null },
      { second: 1, power: null, heartRate: 125, cadence: null, speed: null },
    ],
    powerBands: {},
    heartRateBands: {},
  });
  const r = await call(w, "GET", "a", { ride: "hr" });
  assert.equal(r.status, 200);
  const got: {
    analysis: { ridden: unknown; chart: { heartRate: number[] } };
    hasPower: boolean;
  } = JSON.parse(JSON.stringify(r.body));
  assert.equal(got.hasPower, false);
  assert.equal(got.analysis.ridden, null);
  assert.deepEqual(got.analysis.chart.heartRate, [120, 125]);
});

test("1545-S1 the detail answer reads stored results and never the Ride File copy", async () => {
  const w = world();
  const lines = ridden();
  assert.equal((await upload(w, "up", lines)).status, 200);
  const asked: string[] = [];
  w.blobs.get = async (p) => {
    asked.push(p);
    return null;
  };
  const r = await call(w, "GET", "a", { ride: "up" });
  assert.equal(r.status, 200);
  const got: { analysis: unknown; hasPower: boolean } = JSON.parse(
    JSON.stringify(r.body),
  );
  assert.equal(got.hasPower, true);
  assert.deepEqual(
    got.analysis,
    JSON.parse(JSON.stringify(analyseRide(lines))),
  );
  assert.deepEqual(asked, []);
});

test("1545-S2 a Ride whose stored result has no power reads no Ride File copy", async () => {
  const w = world();
  assert.equal((await upload(w, "hr", ridden())).status, 200);
  await w.resultsDb.putResult("u1", {
    id: "hr",
    startedAt: NOW - 86_400_000,
    outdoor: false,
    hasPower: false,
    bests: [],
    samples: [
      { second: 0, power: null, heartRate: 120, cadence: null, speed: null },
      { second: 1, power: null, heartRate: 125, cadence: null, speed: null },
    ],
    powerBands: {},
    heartRateBands: {},
  });
  const asked: string[] = [];
  const inner = w.blobs.get;
  w.blobs.get = async (p) => {
    asked.push(p);
    return inner(p);
  };
  const r = await call(w, "GET", "a", { ride: "hr" });
  assert.equal(r.status, 200);
  const got: {
    analysis: { ridden: unknown; chart: { heartRate: number[] } };
    hasPower: boolean;
  } = JSON.parse(JSON.stringify(r.body));
  assert.equal(got.hasPower, false);
  assert.equal(got.analysis.ridden, null);
  assert.deepEqual(got.analysis.chart.heartRate, [120, 125]);
  assert.deepEqual(asked, []);
});
