import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "./auth.js";
import type { DailyFitnessDb, DailyFitnessRow } from "./dailyFitness.js";

const calendar = await import("./calendarRange.js").catch(() => undefined);
type Plans = import("./planRecords.js").PlanRecordsDb;
type Rides = import("./rideRecords.js").RideRecordsDb;

const auth: Auth = { verify: async () => ({ userId: "u1" }) };
const k42 = Math.exp(-1 / 42);
const k7 = Math.exp(-1 / 7);
const rides: Rides = {
  listRecords: async () => [],
  getRecord: async () => null,
  putRecord: async () => {},
};

interface Week {
  weekStart: string;
  plannedLoad: number;
  riddenLoad: number;
  projected: { fitness: number; fatigue: number; form: number };
}

const projectedFor = async (
  now: string,
  r: { day: string; load: number; fitness: number; fatigue: number },
  planned: { date: string; load: number }[],
) => {
  const stored: DailyFitnessRow[] = [
    {
      day: r.day,
      load: r.load,
      rideCount: r.load > 0 ? 1 : 0,
      durationSeconds: 0,
      distanceMeters: 0,
      fitness: r.fitness,
      fatigue: r.fatigue,
      form: r.fitness - r.fatigue,
    },
  ];
  const daily: DailyFitnessDb = {
    range: async (_u, from, to) =>
      stored.filter((x) => x.day >= from && x.day <= to),
    before: async () => null,
    count: async () => stored.length,
    replaceFrom: async () => {},
  };
  const plans: Plans = {
    list: async () =>
      planned.map((p) => ({
        ...p,
        name: "w",
        text: "",
        at: 0,
      })),
    put: async () => {},
    remove: async () => {},
  };
  const reply = await calendar?.handleCalendarRange(
    {
      method: "GET",
      authorization: "Bearer a",
      query: { from: "2026-12-14", to: "2026-12-20", tz: "0" },
      now: Date.parse(now),
    },
    { auth, rides, plans, daily },
  );
  const body = JSON.parse(JSON.stringify(reply?.body ?? {}));
  const weeks: Week[] = body.weeks ?? [];
  return weeks.find((w) => w.weekStart === "2026-12-14");
};
const near = (a: number | undefined, b: number) =>
  assert.ok(Math.abs((a ?? Number.NaN) - b) < 1e-9, `${a} vs ${b}`);

test("1548-S1 a planned Workout tomorrow is added to the newest stored Fitness stepped once", async () => {
  const w = await projectedFor(
    "2026-12-19T12:00:00Z",
    { day: "2026-12-19", load: 0, fitness: 67.3, fatigue: 60 },
    [{ date: "2026-12-20", load: 84 }],
  );
  near(w?.projected.fitness, 67.3 * k42 + 84 * (1 - k42));
  near(w?.projected.fatigue, 60 * k7 + 84 * (1 - k7));
});

test("1548-S2 each day after the newest stored day is stepped once", async () => {
  const w = await projectedFor(
    "2026-12-19T12:00:00Z",
    { day: "2026-12-16", load: 0, fitness: 70, fatigue: 60 },
    [],
  );
  near(w?.projected.fitness, 70 * k42 ** 4);
  near(w?.projected.fatigue, 60 * k7 ** 4);
});

test("1548-S3 when the newest stored day is Sunday the projection is that row", async () => {
  const w = await projectedFor(
    "2026-12-20T12:00:00Z",
    { day: "2026-12-20", load: 84, fitness: 67.7, fatigue: 63.2 },
    [],
  );
  near(w?.projected.fitness, 67.7);
  near(w?.projected.fatigue, 63.2);
  near(w?.projected.form, 4.5);
});

test("1548-S4 today's planned Workout is added once and today is not decayed again", async () => {
  const w = await projectedFor(
    "2026-12-19T12:00:00Z",
    { day: "2026-12-19", load: 0, fitness: 67.3, fatigue: 60 },
    [{ date: "2026-12-19", load: 60 }],
  );
  assert.equal(w?.plannedLoad, 60);
  near(w?.projected.fitness, (67.3 + 60 * (1 - k42)) * k42);
  near(w?.projected.fatigue, (60 + 60 * (1 - k7)) * k7);
});

test("1548-S5 a ridden today is not stepped again nor planned over", async () => {
  const w = await projectedFor(
    "2026-12-19T12:00:00Z",
    { day: "2026-12-19", load: 50, fitness: 67.3, fatigue: 60 },
    [{ date: "2026-12-19", load: 60 }],
  );
  assert.equal(w?.plannedLoad, 0);
  assert.equal(w?.riddenLoad, 50);
  near(w?.projected.fitness, 67.3 * k42);
  near(w?.projected.fatigue, 60 * k7);
});

test("1548-S6 Sunday's planned Workout is added without decaying Sunday first", async () => {
  const w = await projectedFor(
    "2026-12-20T12:00:00Z",
    { day: "2026-12-20", load: 0, fitness: 66, fatigue: 55 },
    [{ date: "2026-12-20", load: 84 }],
  );
  near(w?.projected.fitness, 66 + 84 * (1 - k42));
  near(w?.projected.fatigue, 55 + 84 * (1 - k7));
});
