import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "./auth.js";
import type { DailyFitnessDb, DailyFitnessRow } from "./dailyFitness.js";

const calendar = await import("./calendarRange.js").catch(() => undefined);
const mod = await import("./dailyFitness.js").catch(() => undefined);
type Plans = import("./planRecords.js").PlanRecordsDb;
type Rides = import("./rideRecords.js").RideRecordsDb;

const auth: Auth = { verify: async () => ({ userId: "u1" }) };
const NOW = Date.parse("2026-12-09T12:00:00Z"); // Wednesday
const row = (day: string, load: number, fitness: number, fatigue: number) =>
  ({
    day,
    load,
    rideCount: load > 0 ? 1 : 0,
    durationSeconds: load > 0 ? 3600 : 0,
    distanceMeters: 0,
    fitness,
    fatigue,
    form: fitness - fatigue,
  }) satisfies DailyFitnessRow;
const stored = [
  row("2026-12-06", 0, 50, 40),
  row("2026-12-07", 40, 49, 35),
  row("2026-12-08", 0, 50, 45),
  row("2026-12-09", 0, 49, 39),
];
const daily: DailyFitnessDb = {
  range: async (_u, from, to) =>
    stored.filter((r) => r.day >= from && r.day <= to),
  before: async () => null,
  count: async () => stored.length,
  replaceFrom: async () => {},
};
const rides: Rides = {
  listRecords: async () => [],
  getRecord: async () => null,
  putRecord: async () => {},
};
const plan = (date: string, load: number) => ({
  date,
  name: "w",
  text: "",
  load,
  version: 1,
  deleted: false,
});
const plans = {
  list: async () => [plan("2026-12-10", 50), plan("2026-12-12", 30)],
} as unknown as Plans;

const week = async () => {
  const r = await calendar?.handleCalendarRange(
    {
      method: "GET",
      authorization: "Bearer a",
      query: { from: "2026-12-07", to: "2026-12-13", tz: "0" },
      now: NOW,
    },
    { auth, rides, plans, daily },
  );
  const body = (r as { body: { weeks: Record<string, unknown>[] } }).body;
  return body.weeks.find((w) => w.weekStart === "2026-12-07");
};

test("1049-S1 this week's Load counts the planned Workouts with Planned and Ridden Load", async () => {
  const w = await week();
  assert.equal(w?.load, 120);
  assert.equal(w?.plannedLoad, 80);
  assert.equal(w?.riddenLoad, 40);
});

test("1049-S2 this week's Projected Fitness, Fatigue and Form equal the Fitness chart's projected values for Sunday", async () => {
  const w = await week();
  const projected = w?.projected as Record<string, number> | undefined;
  assert.ok(projected);
  const f = await mod?.handleFitness(
    {
      method: "GET",
      authorization: "Bearer a",
      query: { from: "2026-12-06", to: "2026-12-09" },
      now: NOW,
    },
    { auth, daily, rides, plans },
  );
  const chart = (f as { body: { projected: Record<string, number> } }).body
    .projected;
  assert.ok(chart);
  assert.equal(chart.day, "2026-12-13");
  assert.equal(projected.fitness, chart.fitness);
  assert.equal(projected.fatigue, chart.fatigue);
  assert.equal(projected.form, chart.form);
});
