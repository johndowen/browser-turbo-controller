import assert from "node:assert/strict";
import { test } from "node:test";
import { fitnessSeries } from "@turbo/core";
import type { Auth } from "./auth.js";
import type { DailyFitnessDb, DailyFitnessRow } from "./dailyFitness.js";
import type { RideRecordsDb } from "./rideRecords.js";
import type { SettingRecordsDb } from "./settingRecords.js";

const { handleFitness } = await import("./dailyFitness.js");
const auth: Auth = { verify: async () => ({ userId: "u1" }) };

const mk = (id: string, day: string, load: number) => ({
  id,
  startedAt: Date.parse(`${day}T10:00:00Z`),
  durationSeconds: 3600,
  load,
  source: "app",
  name: id,
  version: 1,
  deleted: false,
  pointer: id,
});

interface Day {
  date: string;
  fitness: number;
  fatigue: number;
}

const world = (withForm: boolean) => {
  const held = [mk("a", "2026-09-05", 80)];
  let stored: DailyFitnessRow[] = [];
  const noRanges: number[] = [];
  const noDays: string[] = [];
  const calls = {
    listRecords: 0,
    replaceFrom: 0,
    listRange: noRanges,
    range: 0,
    before: noDays,
  };
  const daily: DailyFitnessDb = {
    range: async (_u, from, to) => {
      calls.range++;
      return stored.filter((x) => x.day >= from && x.day <= to);
    },
    before: async (_u, day) => {
      calls.before.push(day);
      return stored.filter((x) => x.day < day).pop() ?? null;
    },
    count: async () => stored.length,
    replaceFrom: async (_u, from, rows) => {
      calls.replaceFrom++;
      stored = [...stored.filter((x) => x.day < from), ...rows];
    },
  };
  const rideDb: RideRecordsDb = {
    listRecords: async () => {
      calls.listRecords++;
      return held;
    },
    listRange: async (_u: string, from: number) => {
      calls.listRange.push(from);
      return held.filter((r) => r.startedAt >= from);
    },
    getRecord: async () => null,
    putRecord: async () => {},
  };
  const settings: SettingRecordsDb = {
    list: async () =>
      withForm
        ? [
            {
              key: "startingForm",
              value: JSON.stringify({
                fitness: 60,
                fatigue: 50,
                asOf: "2026-09-01",
              }),
              at: 0,
            },
          ]
        : [],
    put: async () => {},
  };
  const ask = async (now: string) => {
    calls.listRecords = 0;
    calls.replaceFrom = 0;
    calls.listRange = [];
    calls.range = 0;
    calls.before = [];
    const reply = await handleFitness(
      {
        method: "GET",
        authorization: "Bearer a",
        query: {},
        now: Date.parse(now),
      },
      { auth, rides: rideDb, daily, settings },
    );
    const parsed: { days: Day[] } = JSON.parse(JSON.stringify(reply.body));
    return {
      status: reply.status,
      days: parsed.days,
      calls: {
        ...calls,
        listRange: [...calls.listRange],
        before: [...calls.before],
      },
    };
  };
  return { ask, held };
};

test("1673-S1 a second whole-history ask with a starting Fitness reads only the stored days", async () => {
  const w = world(true);
  const first = await w.ask("2026-09-10T12:00:00Z");
  const r = await w.ask("2026-09-10T12:00:00Z");
  assert.equal(r.status, 200);
  assert.deepEqual(r.days, first.days);
  assert.equal(r.days.length, 10);
  assert.equal(r.days[0]?.date, "2026-09-01");
  assert.equal(r.days[9]?.date, "2026-09-10");
  assert.equal(r.calls.listRecords, 0);
  assert.equal(r.calls.replaceFrom, 0);
  assert.equal(r.calls.listRange.length, 0);
});

test("1673-S2 a whole-history ask after a new Ride works out only the new days", async () => {
  const w = world(true);
  await w.ask("2026-09-10T12:00:00Z");
  w.held.push(mk("b", "2026-09-11", 40));
  const r = await w.ask("2026-09-11T12:00:00Z");
  assert.equal(r.calls.listRecords, 0);
  assert.equal(r.calls.replaceFrom, 1);
  assert.deepEqual(r.calls.listRange, [Date.parse("2026-09-11T00:00:00Z")]);
  assert.equal(r.days.length, 11);
  assert.equal(r.days[0]?.date, "2026-09-01");
  assert.equal(r.days[10]?.date, "2026-09-11");
  const series = fitnessSeries({
    loads: new Map([
      ["2026-09-05", 80],
      ["2026-09-11", 40],
    ]),
    start: { date: "2026-09-01", fitness: 60, fatigue: 50 },
    finalDay: "2026-09-11",
  });
  const want = series[series.length - 1];
  const last = r.days[10];
  assert.ok(want && last);
  assert.ok(Math.abs(last.fitness - want.fitness) < 1e-9);
  assert.ok(Math.abs(last.fatigue - want.fatigue) < 1e-9);
});

test("1673-S3 a second whole-history ask without a starting Fitness reads the stored days once", async () => {
  const w = world(false);
  await w.ask("2026-09-10T12:00:00Z");
  const r = await w.ask("2026-09-10T12:00:00Z");
  assert.equal(r.calls.range, 1);
  assert.deepEqual(r.calls.before, ["9999-12-31"]);
  assert.equal(r.calls.listRecords, 0);
});
