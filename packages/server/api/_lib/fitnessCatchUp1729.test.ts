import assert from "node:assert/strict";
import { test } from "node:test";
import { fitnessSeries } from "@turbo/core";
import type { Auth } from "./auth.js";
import type { DailyFitnessDb, DailyFitnessRow } from "./dailyFitness.js";
import { handleFitness } from "./dailyFitness.js";
import {
  handleRideRecords,
  type RideRecord,
  type RideRecordsDb,
} from "./rideRecords.js";
import type { RideBlobs } from "./rides.js";

const auth: Auth = { verify: async () => ({ userId: "u1" }) };
const NOW = Date.parse("2026-07-10T12:00:00Z");
const ride = (
  id: string,
  day: string,
  load: number,
  seq: number,
  deleted = false,
): RideRecord => ({
  id,
  startedAt: Date.parse(`${day}T10:00:00Z`),
  durationSeconds: 3600,
  load,
  source: "app",
  name: id,
  version: 1,
  deleted,
  pointer: id,
  seq,
});
const series = (loads: [string, number][]) =>
  fitnessSeries({ loads: new Map(loads), finalDay: "2026-07-10" });

const world = (
  rides: RideRecord[],
  storedLoads: [string, number][],
  mark: number,
) => {
  const held = new Map(rides.map((r) => [r.id, r]));
  let stored: DailyFitnessRow[] = series(storedLoads).map((s) => ({
    day: s.date,
    load: s.load,
    rideCount: 0,
    durationSeconds: 0,
    distanceMeters: 0,
    fitness: s.fitness,
    fatigue: s.fatigue,
    form: s.form,
  }));
  const calls = { throughSeq: 0, replaceFrom: 0, listChanged: 0 };
  const firstDays: string[] = [];
  let failNext = false;
  let marked = mark;
  const daily: DailyFitnessDb = {
    range: async (_u, from, to) =>
      stored.filter((x) => x.day >= from && x.day <= to),
    before: async (_u, day) => stored.filter((x) => x.day < day).pop() ?? null,
    count: async () => stored.length,
    replaceFrom: async (_u, from, rows) => {
      calls.replaceFrom++;
      firstDays.push(from);
      if (failNext) {
        failNext = false;
        throw new Error("db down");
      }
      stored = [...stored.filter((x) => x.day < from), ...rows];
    },
    throughSeq: async () => {
      calls.throughSeq++;
      return marked;
    },
    setThroughSeq: async (_u, seq) => {
      marked = seq;
    },
  };
  const db: RideRecordsDb = {
    listRecords: async () => [...held.values()],
    lastSeq: async () =>
      Math.max(0, ...[...held.values()].map((r) => r.seq ?? 0)),
    listChanged: async (_u, since) => {
      calls.listChanged++;
      return [...held.values()].filter((r) => (r.seq ?? 0) > since);
    },
    getRecord: async (_u, id) => held.get(id) ?? null,
    putRecord: async (_u, row) => {
      held.set(row.id, row);
    },
  };
  const blobs: RideBlobs = {
    put: async () => {},
    get: async () => null,
    list: async () => [],
    remove: async () => {},
  };
  const get = async () => {
    const r = await handleFitness(
      { method: "GET", authorization: "Bearer a", query: {}, now: NOW },
      { auth, daily, rides: db },
    );
    const body: {
      days: {
        date: string;
        load: number;
        fitness: number;
        fatigue: number;
        form: number;
      }[];
    } = JSON.parse(JSON.stringify(r.body));
    return body.days;
  };
  const put = (id: string, at: string, load: number) =>
    handleRideRecords(
      {
        method: "PUT",
        authorization: "Bearer a",
        query: {},
        body: {
          id,
          startedAt: Date.parse(at),
          durationSeconds: 600,
          load,
          source: "power",
          name: id,
          lines: ['{"ts":1}'],
          summary: null,
        },
        now: NOW,
      },
      { auth, db, blobs, daily },
    );
  return {
    get,
    put,
    calls,
    firstDays,
    mark: () => marked,
    failNext: () => {
      failNext = true;
    },
  };
};
const two = () => [
  ride("a", "2026-07-01", 50, 1),
  ride("b", "2026-07-05", 100, 2),
];

test("1729-S1 a Ride changed after the stored days were worked out is put right", async () => {
  const w = world(two(), [["2026-07-01", 50]], 1);
  const days = await w.get();
  const want = series([
    ["2026-07-01", 50],
    ["2026-07-05", 100],
  ]);
  assert.equal(days.length, 10);
  assert.equal(days.find((d) => d.date === "2026-07-05")?.load, 100);
  for (const d of days) {
    const s = want.find((x) => x.date === d.date);
    assert.deepEqual(d, {
      date: d.date,
      load: s?.load,
      fitness: s?.fitness,
      fatigue: s?.fatigue,
      form: s?.form,
    });
  }
  assert.equal(w.mark(), 2);
});

test("1729-S2 stored days that are up to date are read once and not worked out", async () => {
  const w = world(
    two(),
    [
      ["2026-07-01", 50],
      ["2026-07-05", 100],
    ],
    2,
  );
  await w.get();
  assert.equal(w.calls.throughSeq, 1);
  assert.equal(w.calls.replaceFrom, 0);
  assert.equal(w.calls.listChanged, 0);
  assert.equal(w.mark(), 2);
});

test("1729-S3 a Ride deleted after the stored days were worked out is put right", async () => {
  const w = world(
    [ride("a", "2026-07-01", 50, 1), ride("b", "2026-07-05", 100, 3, true)],
    [
      ["2026-07-01", 50],
      ["2026-07-05", 100],
    ],
    2,
  );
  const days = await w.get();
  assert.equal(days.length, 10);
  assert.equal(days.find((d) => d.date === "2026-07-05")?.load, 0);
  assert.equal(w.firstDays[0], "2026-07-05");
});

test("1729-S4 stored days with no mark are put right", async () => {
  const w = world(two(), [["2026-07-01", 50]], 0);
  const days = await w.get();
  assert.equal(days.find((d) => d.date === "2026-07-05")?.load, 100);
  assert.equal(w.mark(), 2);
});

test("1729-S5 saving a Ride moves the mark so the next answer works out nothing", async () => {
  const w = world([ride("a", "2026-07-01", 50, 1)], [["2026-07-01", 50]], 1);
  await w.put("c", "2026-07-03T08:00:00Z", 40);
  assert.equal(w.mark(), 2);
  w.calls.replaceFrom = 0;
  const days = await w.get();
  assert.equal(w.calls.replaceFrom, 0);
  assert.equal(days.length, 10);
  assert.equal(days.find((d) => d.date === "2026-07-03")?.load, 40);
});

test("1729-S6 a failed recompute leaves the mark so the next answer catches up", async () => {
  const w = world([ride("a", "2026-07-01", 50, 1)], [["2026-07-01", 50]], 1);
  w.failNext();
  await w.put("x", "2026-07-02T08:00:00Z", 60);
  await w.put("y", "2026-07-08T08:00:00Z", 30);
  assert.equal(w.mark(), 1);
  const days = await w.get();
  assert.equal(days.find((d) => d.date === "2026-07-02")?.load, 60);
  assert.equal(days.find((d) => d.date === "2026-07-08")?.load, 30);
  assert.equal(w.mark(), 3);
});
