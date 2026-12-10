import assert from "node:assert/strict";
import { test } from "node:test";
import { fitnessSeries } from "../../packages/core/src/fitness.js";
import type { Auth } from "./auth.js";

const mod = await import("./dailyFitness.js").catch(() => undefined);
type Rides = import("./rideRecords.js").RideRecordsDb;
type Row = import("./rideRecords.js").RideRecord;
type Daily = import("./dailyFitness.js").DailyFitnessDb;
type DayRow = import("./dailyFitness.js").DailyFitnessRow;
type Form = { fitness: number; fatigue: number; asOf: string };

const auth: Auth = {
  verify: async (t) => (t === "a" ? { userId: "u1" } : null),
};
const at = (day: string) => Date.parse(`${day}T12:00:00Z`);
const ride = (id: string, day: string, load: number): Row => ({
  id,
  startedAt: at(day),
  durationSeconds: 3600,
  load,
  source: "x",
  name: id,
  summary: null,
  version: 1,
  deleted: false,
  pointer: `p/${id}`,
});
const fakes = (records: Row[]) => {
  const rows = new Map<string, DayRow>();
  const rides: Rides = {
    listRecords: async () => records,
    getRecord: async () => null,
    putRecord: async () => {},
  };
  const daily: Daily = {
    range: async (_u, from, to) =>
      [...rows.values()]
        .filter((r) => r.day >= from && r.day <= to)
        .sort((a, b) => a.day.localeCompare(b.day)),
    before: async (_u, day) =>
      [...rows.values()]
        .filter((r) => r.day < day)
        .sort((a, b) => b.day.localeCompare(a.day))[0] ?? null,
    count: async () => rows.size,
    replaceFrom: async (_u, day, put) => {
      for (const k of [...rows.keys()]) if (k >= day) rows.delete(k);
      for (const r of put) rows.set(r.day, r);
    },
  };
  return { rides, daily };
};
const NOW = at("2026-09-10");
const record = (key: string, value: unknown) => ({
  key,
  value: JSON.stringify(value),
  at: 1,
});
const read = async (
  f: ReturnType<typeof fakes>,
  stored: { key: string; value: string; at: number }[],
  legacy?: Record<string, { value: unknown; at: number }>,
) => {
  const reply = await mod?.handleFitness(
    {
      method: "GET",
      authorization: "Bearer a",
      query: { from: "2026-08-01", to: "2026-09-10" },
      now: NOW,
    },
    {
      auth,
      daily: f.daily,
      rides: f.rides,
      settings: { list: async () => stored, put: async () => {} },
      ...(legacy
        ? {
            legacySettings: {
              allSettings: async () => legacy,
              putSetting: async () => {},
            },
          }
        : {}),
    },
  );
  return (
    (reply?.body as { days?: Record<string, number | string>[] } | undefined)
      ?.days ?? []
  );
};
const form60: Form = { fitness: 60, fatigue: 50, asOf: "2026-09-01" };

test("1169-S2 the account series starts from the starting Fitness and Fatigue on the as-of date", async () => {
  const f = fakes([ride("a", "2026-09-05", 80)]);
  const days = await read(f, [record("startingForm", form60)]);
  assert.equal(days[0]?.date, "2026-09-01");
  assert.ok(Math.abs(Number(days[0]?.form) - 10) < 1e-9);
  assert.ok(Math.abs(Number(days[0]?.fitness) - 60) < 2);
  assert.ok(Math.abs(Number(days[0]?.fatigue) - 50) < 8);
});

test("1169-S3 the account series matches the on-device fitnessSeries for every day", async () => {
  const f = fakes([ride("a", "2026-09-05", 80), ride("b", "2026-09-07", 40)]);
  const days = await read(f, [record("startingForm", form60)]);
  const device = fitnessSeries({
    loads: new Map([
      ["2026-09-05", 80],
      ["2026-09-07", 40],
    ]),
    start: { date: "2026-09-01", fitness: 60, fatigue: 50 },
    finalDay: "2026-09-10",
  });
  assert.ok(device.length > 0);
  assert.equal(days.length, device.length);
  for (const [i, d] of device.entries()) {
    assert.equal(days[i]?.date, d.date);
    assert.ok(Math.abs(Number(days[i]?.fitness) - d.fitness) < 1e-9);
    assert.ok(Math.abs(Number(days[i]?.fatigue) - d.fatigue) < 1e-9);
    assert.ok(Math.abs(Number(days[i]?.form) - d.form) < 1e-9);
  }
});

test("1169-S4 saving a new starting Fitness makes the next answer start from it", async () => {
  const f = fakes([ride("a", "2026-09-05", 80)]);
  const first = await read(f, [record("startingForm", form60)]);
  assert.ok(Math.abs(Number(first[0]?.form) - 10) < 1e-9);
  const next = await read(f, [
    record("startingForm", { ...form60, fitness: 70 }),
  ]);
  assert.ok(Math.abs(Number(next[0]?.form) - 20) < 1e-9);
});

test("1169-S5 the old rider_settings startingForm is used when the account has none", async () => {
  const f = fakes([ride("a", "2026-09-05", 80)]);
  const days = await read(f, [], {
    startingForm: {
      value: { fitness: 55, fatigue: 45, asOf: "2026-09-01" },
      at: 1,
    },
  });
  assert.ok(Math.abs(Number(days[0]?.form) - 10) < 1e-9);
  assert.ok(Math.abs(Number(days[0]?.fitness) - 55) < 2);
});

test("1169-S6 with no starting values anywhere the series starts from zero", async () => {
  const f = fakes([ride("a", "2026-09-05", 80)]);
  const days = await read(f, [], {});
  assert.equal(days[0]?.date, "2026-09-05");
  assert.ok(Number(days[0]?.fitness) < 5);
});
