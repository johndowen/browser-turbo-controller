import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "./auth.js";
import type { DailyFitnessDb, DailyFitnessRow } from "./dailyFitness.js";
import type { RideRecord, RideRecordsDb } from "./rideRecords.js";

const calendar = await import("./calendarRange.js").catch(() => undefined);
const auth: Auth = { verify: async () => ({ userId: "u1" }) };
const DAY = 86_400_000;
const first = Date.parse("2026-10-22T12:00:00Z");

const records: RideRecord[] = Array.from({ length: 60 }, (_, i) => ({
  id: `r${i + 1}`,
  startedAt: first + i * DAY,
  durationSeconds: 3600,
  load: 50,
  source: "app",
  name: "Ride",
  version: 1,
  deleted: false,
  pointer: `p${i + 1}`,
}));
const rows: DailyFitnessRow[] = Array.from({ length: 60 }, (_, i) => ({
  day: new Date(first + i * DAY).toISOString().slice(0, 10),
  load: 50,
  rideCount: 1,
  durationSeconds: 3600,
  distanceMeters: 0,
  fitness: 10,
  fatigue: 10,
  form: 0,
}));

const setup = () => {
  const returned = { n: 0 };
  const calls: { m: string; args: unknown[] }[] = [];
  const rides: RideRecordsDb = {
    listRecords: async () => {
      returned.n += records.length;
      return [...records];
    },
    listRange: async (_u, from, to) => {
      const out = records.filter(
        (r) => r.startedAt >= from && r.startedAt < to,
      );
      returned.n += out.length;
      return out;
    },
    getRecord: async () => null,
    putRecord: async () => {},
  };
  const daily: DailyFitnessDb = {
    range: async (_u, from, to) => {
      calls.push({ m: "range", args: [from, to] });
      return rows.filter((x) => x.day >= from && x.day <= to);
    },
    before: async (_u, day) => {
      calls.push({ m: "before", args: [day] });
      return (
        [...rows].reverse().find((x) => x.day < day || day === "9999-12-31") ??
        null
      );
    },
    count: async () => rows.length,
    replaceFrom: async () => {},
  };
  const plans = {
    list: async () => [],
    put: async () => {},
    remove: async () => {},
  };
  return { returned, calls, rides, daily, plans };
};
const ask = (s: ReturnType<typeof setup>) =>
  calendar?.handleCalendarRange(
    {
      method: "GET",
      authorization: "Bearer t",
      query: { from: "2026-12-14", to: "2026-12-20", tz: "0" },
      now: Date.parse("2026-12-20T13:00:00Z"),
    },
    { auth, rides: s.rides, plans: s.plans, daily: s.daily },
  );

const ids = (body: unknown): string[] =>
  typeof body === "object" &&
  body !== null &&
  "rides" in body &&
  Array.isArray(body.rides)
    ? body.rides.map((x: { id: string }) => x.id)
    : [];

test("1593-S1 the Calendar reads only the Rides of the dates on screen", async () => {
  const s = setup();
  const r = await ask(s);
  const body: unknown = r?.body;
  assert.deepEqual(ids(body), [
    "r54",
    "r55",
    "r56",
    "r57",
    "r58",
    "r59",
    "r60",
  ]);
  assert.equal(s.returned.n, 7);
});

test("1593-S2 the newest stored Fitness day is found from one row", async () => {
  const s = setup();
  await ask(s);
  assert.equal(
    s.calls.filter((c) => c.m === "range" && c.args[1] === "9999-12-31").length,
    0,
  );
  assert.equal(
    s.calls.filter((c) => c.m === "before" && c.args[0] === "9999-12-31")
      .length,
    1,
  );
});
