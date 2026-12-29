import assert from "node:assert/strict";
import { test } from "node:test";
import {
  analyseRide,
  memoryRideFileStore,
  Ride,
  simulatedTurbo,
} from "@turbo/core";
import type { Auth } from "./auth.js";
import { handleCalendarRange } from "./calendarRange.js";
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

const linesOf = (body: unknown): unknown[] =>
  typeof body === "object" &&
  body !== null &&
  "lines" in body &&
  Array.isArray(body.lines)
    ? body.lines
    : [];

test("2198-S2 a route line is added to a stored Ride and the rest stays as it was", async () => {
  const w = world();
  const T = NOW - 86_400_000;
  const samples = [0, 1000, 2000].map((d) => ({
    ts: T + d,
    power: 200,
    heartRate: null,
    cadence: null,
    speed: null,
    distance: null,
  }));
  const rideLine = JSON.stringify({
    type: "outdoor-ride",
    ts: T,
    ride: {
      identity: `${T}:serial-1`,
      startedAt: T,
      samples,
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
      load: { load: 0, method: "none", ftp: 200, thresholdHeartRate: null },
    },
  });
  const loadLine = JSON.stringify({
    type: "outdoor-load",
    ts: T + 100000,
    load: { load: 55, method: "manual", ftp: 200, thresholdHeartRate: null },
  });
  const metaLine = JSON.stringify({
    type: "outdoor-meta",
    ts: T + 200000,
    name: "Morning loop",
    indoor: true,
  });
  const put = (name: string, lines: string[]) =>
    call(
      w,
      "PUT",
      "a",
      {},
      {
        id: "r1",
        startedAt: T,
        durationSeconds: 3,
        load: 55,
        source: "fit",
        name,
        lines,
      },
    );
  await put("Morning loop", [rideLine, loadLine, metaLine]);
  const routeLine = JSON.stringify({
    type: "outdoor-route",
    ts: T,
    points: [
      [T, 51.5, -0.1],
      [T + 1000, 51.50001, -0.10002],
      [T + 2000, 51.50002, -0.10004],
    ],
  });
  const before = await call(w, "GET", "a", { ride: "r1" });
  const added = await call(
    w,
    "POST",
    "a",
    { route: "r1" },
    { line: routeLine },
  );
  assert.equal(added.status, 200);
  assert.deepEqual(added.body, { added: true, version: 2 });
  const stored = await call(w, "GET", "a", { stored: "r1" });
  assert.deepEqual(linesOf(stored.body), [
    rideLine,
    loadLine,
    metaLine,
    routeLine,
  ]);
  assert.deepEqual(await call(w, "GET", "a", { ride: "r1" }), before);
  const again = await call(
    w,
    "POST",
    "a",
    { route: "r1" },
    { line: routeLine },
  );
  assert.deepEqual(again.body, { added: false });
  assert.equal(
    (await call(w, "POST", "a", { route: "nope" }, { line: routeLine })).status,
    404,
  );
  const bad = await call(
    w,
    "POST",
    "a",
    { route: "r1" },
    { line: JSON.stringify({ type: "outdoor-meta", ts: T, name: "Other" }) },
  );
  assert.equal(bad.status, 400);
  assert.deepEqual(bad.body, { error: "Bad route." });
  const renameLine = JSON.stringify({
    type: "outdoor-meta",
    ts: T + 300000,
    name: "Hill loop",
  });
  await put("Hill loop", [rideLine, loadLine, metaLine, renameLine]);
  const last = await call(w, "GET", "a", { stored: "r1" });
  assert.deepEqual(linesOf(last.body), [
    rideLine,
    loadLine,
    metaLine,
    renameLine,
    routeLine,
  ]);
});

test("2213-S2 a stored Ride gets its route shape from a route line, once, and the Calendar carries it", async () => {
  const w = world();
  const T = NOW - 86_400_000;
  const plans = {
    list: async () => [],
    put: async () => {},
    remove: async () => {},
  };
  const load = { load: 1, method: "power", ftp: 200, thresholdHeartRate: null };
  const rideLine = JSON.stringify({
    type: "outdoor-ride",
    ts: T,
    ride: {
      identity: "x",
      startedAt: T,
      samples: [200, 200, 400].map((power, i) => ({
        ts: T + i * 1000,
        power,
        heartRate: null,
        cadence: null,
        speed: null,
        distance: null,
      })),
      summary: {
        durationSeconds: 3,
        elapsedSeconds: 3,
        averagePower: 267,
        averageHeartRate: null,
        averageCadence: null,
        maxPower: 400,
        maxHeartRate: null,
        averageSpeed: null,
        distanceMeters: null,
      },
      load,
    },
  });
  const summary = {
    name: "Loop",
    startedAt: T,
    durationSeconds: 3,
    load: 1,
    plannedLoad: null,
    loadSource: "power",
    outdoor: true,
    averagePower: 267,
    averageHeartRate: null,
    distanceMeters: null,
    powerGraph: [],
  };
  const put = () =>
    call(
      w,
      "PUT",
      "a",
      {},
      {
        id: "r1",
        startedAt: T,
        durationSeconds: 3,
        load: 1,
        source: "fit",
        name: "Loop",
        lines: [rideLine],
        summary,
      },
    );
  const routeLine = JSON.stringify({
    type: "outdoor-route",
    ts: T,
    points: [
      [T, 51.50004, -0.10004],
      [T + 1000, 51.50126, -0.10049],
      [T + 2000, 51.502, -0.101],
    ],
  });
  const post = () => call(w, "POST", "a", { route: "r1" }, { line: routeLine });
  const calendar = async () => {
    const answer = await handleCalendarRange(
      {
        method: "GET",
        authorization: "Bearer a",
        query: { from: "2001-09-01", to: "2001-09-30", tz: "0" },
        now: NOW,
      },
      { auth, rides: w.db, plans },
    );
    const body: unknown = answer.body;
    return typeof body === "object" &&
      body !== null &&
      "rides" in body &&
      Array.isArray(body.rides)
      ? body.rides[0]?.summary
      : undefined;
  };
  const stored = async () => {
    const row = await w.db.getRecord("u1", "r1");
    return { version: row?.version, summary: row?.summary, row };
  };
  const shapeOf = (v: unknown) =>
    typeof v === "object" && v !== null && "routeShape" in v
      ? v.routeShape
      : undefined;
  const shape = [
    [-0.1, 51.5, 3],
    [-0.1005, 51.5013, 3],
    [-0.101, 51.502, 5],
  ];
  await put();
  assert.equal(shapeOf((await stored()).summary), undefined);
  assert.equal(shapeOf(await calendar()), undefined);
  assert.deepEqual((await post()).body, { added: true, version: 2 });
  let s = await stored();
  assert.equal(s.version, 2);
  assert.deepEqual(s.summary, { ...summary, routeShape: shape });
  assert.deepEqual(await calendar(), { ...summary, routeShape: shape });
  assert.deepEqual((await put()).body, { ok: true, version: 2 });
  s = await stored();
  assert.deepEqual(shapeOf(s.summary), shape);
  assert.ok(s.row);
  await w.db.putRecord("u1", { ...s.row, summary });
  assert.deepEqual((await post()).body, { added: false });
  s = await stored();
  assert.equal(s.version, 3);
  assert.deepEqual(shapeOf(s.summary), shape);
  assert.deepEqual(shapeOf(await calendar()), shape);
  assert.deepEqual((await post()).body, { added: false });
  assert.equal((await stored()).version, 3);
});
