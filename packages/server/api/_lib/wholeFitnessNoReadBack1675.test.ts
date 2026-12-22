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

const world = (form: { fitness: number; fatigue: number } | null) => {
  const held = [mk("a", "2026-09-05", 80)];
  let stored: DailyFitnessRow[] = [];
  let rows = 0;
  let setting = form ? JSON.stringify({ ...form, asOf: "2026-09-01" }) : null;
  const daily: DailyFitnessDb = {
    range: async (_u, from, to) => {
      const r = stored.filter((x) => x.day >= from && x.day <= to);
      rows += r.length;
      return r;
    },
    before: async (_u, day) => stored.filter((x) => x.day < day).pop() ?? null,
    count: async () => stored.length,
    replaceFrom: async (_u, from, r) => {
      stored = [...stored.filter((x) => x.day < from), ...r];
    },
  };
  const rideDb: RideRecordsDb = {
    listRecords: async () => held,
    listRange: async (_u: string, from: number) =>
      held.filter((r) => r.startedAt >= from),
    getRecord: async () => null,
    putRecord: async () => {},
  };
  const settings: SettingRecordsDb = {
    list: async () =>
      setting ? [{ key: "startingForm", value: setting, at: 0 }] : [],
    put: async () => {},
  };
  const ask = async (now: string) => {
    rows = 0;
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
    return { status: reply.status, days: parsed.days, rows };
  };
  return {
    ask,
    held,
    setForm: (f: { fitness: number; fatigue: number }) => {
      setting = JSON.stringify({ ...f, asOf: "2026-09-01" });
    },
  };
};

const lastOf = (series: { fitness: number; fatigue: number }[]) => {
  const l = series[series.length - 1];
  assert.ok(l);
  return l;
};
const near = (
  d: Day | undefined,
  want: { fitness: number; fatigue: number },
) => {
  assert.ok(d);
  assert.ok(Math.abs(d.fitness - want.fitness) < 1e-9);
  assert.ok(Math.abs(d.fatigue - want.fatigue) < 1e-9);
};

test("1675-S1 a first whole-history ask with a starting Fitness reads nothing back", async () => {
  const w = world({ fitness: 60, fatigue: 50 });
  const r = await w.ask("2026-09-10T12:00:00Z");
  assert.equal(r.status, 200);
  assert.equal(r.days.length, 10);
  assert.equal(r.days[0]?.date, "2026-09-01");
  assert.equal(r.days[9]?.date, "2026-09-10");
  near(
    r.days[9],
    lastOf(
      fitnessSeries({
        loads: new Map([["2026-09-05", 80]]),
        start: { date: "2026-09-01", fitness: 60, fatigue: 50 },
        finalDay: "2026-09-10",
      }),
    ),
  );
  assert.equal(r.rows, 0);
});

test("1675-S2 a changed starting Fitness reads back only the as-of check", async () => {
  const w = world({ fitness: 60, fatigue: 50 });
  await w.ask("2026-09-10T12:00:00Z");
  w.setForm({ fitness: 70, fatigue: 40 });
  const r = await w.ask("2026-09-10T12:00:00Z");
  assert.equal(r.days.length, 10);
  assert.equal(r.days[0]?.date, "2026-09-01");
  assert.equal(r.days[9]?.date, "2026-09-10");
  near(
    r.days[9],
    lastOf(
      fitnessSeries({
        loads: new Map([["2026-09-05", 80]]),
        start: { date: "2026-09-01", fitness: 70, fatigue: 40 },
        finalDay: "2026-09-10",
      }),
    ),
  );
  assert.equal(r.rows, 1);
});

test("1675-S3 a whole-history ask after a new Ride reads back only the stored days", async () => {
  const w = world(null);
  await w.ask("2026-09-10T12:00:00Z");
  w.held.push(mk("b", "2026-09-11", 40));
  const r = await w.ask("2026-09-11T12:00:00Z");
  assert.equal(r.days.length, 7);
  assert.equal(r.days[0]?.date, "2026-09-05");
  assert.equal(r.days[6]?.date, "2026-09-11");
  near(
    r.days[6],
    lastOf(
      fitnessSeries({
        loads: new Map([
          ["2026-09-05", 80],
          ["2026-09-11", 40],
        ]),
        finalDay: "2026-09-11",
      }),
    ),
  );
  assert.equal(r.rows, 6);
});
