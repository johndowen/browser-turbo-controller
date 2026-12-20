import assert from "node:assert/strict";
import { test } from "node:test";
import type { Auth } from "./auth.js";

const mod = await import("./dailyFitness.js").catch(() => undefined);
const calendar = await import("./calendarRange.js").catch(() => undefined);
type Rides = import("./rideRecords.js").RideRecordsDb;
type Row = import("./rideRecords.js").RideRecord;
type Daily = import("./dailyFitness.js").DailyFitnessDb;
type DayRow = import("./dailyFitness.js").DailyFitnessRow;

const auth: Auth = {
  verify: async (t) => (t === "a" ? { userId: "u1" } : null),
};
const at = (day: string) => Date.parse(`${day}T18:00:00Z`);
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
  const calls = { replaceFrom: [] as string[], listRecords: 0 };
  const rides: Rides = {
    listRecords: async () => {
      calls.listRecords += 1;
      return records;
    },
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
      calls.replaceFrom.push(day);
      for (const k of [...rows.keys()]) if (k >= day) rows.delete(k);
      for (const r of put) rows.set(r.day, r);
    },
  };
  return { rows, calls, rides, daily };
};
const NOW = at("2026-12-06");
const read = (f: ReturnType<typeof fakes>) =>
  mod?.handleFitness(
    {
      method: "GET",
      authorization: "Bearer a",
      query: { from: "2026-11-01", to: "2026-12-06" },
      now: NOW,
    },
    { auth, daily: f.daily, rides: f.rides },
  );

test("1093-S1 two devices reading the account get the same Fitness, Fatigue and Form for each day", async () => {
  const f = fakes([ride("a", "2026-11-30", 80), ride("b", "2026-12-02", 60)]);
  const phone = await read(f);
  const laptop = await read(f);
  assert.equal(phone?.status, 200);
  const days = (
    (phone as { body: unknown }).body as { days: Record<string, number>[] }
  ).days;
  assert.equal(days.length, 7);
  assert.equal(days[0]?.date, "2026-11-30");
  assert.equal(days[0]?.load, 80);
  assert.ok((days[2]?.fitness ?? 0) > 0);
  assert.deepEqual(laptop, phone);
});

test("1093-S2 the Calendar answer for 30 Nov – 6 Dec carries the week's time, distance, Load, Planned Load and Ridden Load", async () => {
  const f = fakes([
    { ...ride("a", "2026-11-30", 80), summary: { distanceMeters: 20000 } },
    ride("b", "2026-12-02", 60),
  ]);
  const plans = {
    list: async () => [
      { date: "2026-12-04", name: "P", text: "x", load: 90, at: 1 },
    ],
  };
  const reply = await calendar?.handleCalendarRange(
    {
      method: "GET",
      authorization: "Bearer a",
      query: { from: "2026-11-30", to: "2026-12-06", tz: "0" },
    },
    {
      auth,
      rides: f.rides,
      plans: plans as never,
      daily: f.daily,
    },
  );
  const weeks = (
    (reply as { body: unknown }).body as { weeks?: Record<string, unknown>[] }
  ).weeks;
  assert.deepEqual(weeks, [
    {
      weekStart: "2026-11-30",
      rideCount: 2,
      durationSeconds: 7200,
      distanceMeters: 20000,
      load: 140,
      plannedLoad: 90,
      riddenLoad: 140,
    },
  ]);
});

test("1093-S3 a Ride dated 3 Dec uploaded updates the stored days from 3 Dec onwards only, and a later read works nothing out", async () => {
  const records = [ride("a", "2026-11-30", 80), ride("b", "2026-12-05", 40)];
  const f = fakes(records);
  assert.ok(mod);
  const deps = { daily: f.daily, rides: f.rides };
  await mod.recomputeFrom(deps, "u1", "2026-11-01", NOW);
  const before = new Map(f.rows);
  records.push(ride("c", "2026-12-03", 100));
  f.calls.replaceFrom.length = 0;
  await mod.recomputeFrom(deps, "u1", "2026-12-03", NOW);
  assert.deepEqual(f.calls.replaceFrom, ["2026-12-03"]);
  for (const day of ["2026-11-30", "2026-12-01", "2026-12-02"])
    assert.equal(f.rows.get(day), before.get(day));
  assert.equal(f.rows.get("2026-12-03")?.load, 100);
  assert.notEqual(
    f.rows.get("2026-12-06")?.fitness,
    before.get("2026-12-06")?.fitness,
  );
  f.calls.listRecords = 0;
  f.calls.replaceFrom.length = 0;
  const reply = await read(f);
  const days = (
    (reply as { body: unknown }).body as { days: Record<string, number>[] }
  ).days;
  assert.equal(days.find((d) => String(d.date) === "2026-12-03")?.load, 100);
  assert.equal(f.calls.listRecords, 0);
  assert.deepEqual(f.calls.replaceFrom, []);
});

test("1093-S4 the Ride record and sign-in modules the listed tests cover still expose their public functions", async () => {
  const records = await import("./rideRecords.js");
  const me = await import("./me.js");
  assert.equal(typeof records.handleRideRecords, "function");
  assert.ok(Object.keys(me).length > 0);
});

const rangeFakes = (records: Row[]) => {
  const f = fakes(records);
  const lists: string[][] = [];
  const rides: Rides = {
    ...f.rides,
    listRange: async (_u, from, to) => {
      const out = records.filter(
        (r) => r.startedAt >= from && r.startedAt < to,
      );
      lists.push(out.map((r) => r.id));
      return out;
    },
  };
  return { ...f, rides, lists };
};

test("1635-S1 working out from a day reads only the Rides from that day on", async () => {
  assert.ok(mod);
  const all = [
    ride("a", "2026-11-30", 80),
    ride("b", "2026-12-02", 60),
    ride("c", "2026-12-05", 50),
  ];
  const f = rangeFakes(all);
  const now = Date.parse("2026-12-06T18:00:00Z");
  await mod.recomputeFrom(
    { daily: f.daily, rides: fakes(all.slice(0, 2)).rides },
    "u1",
    "0000-01-01",
    now,
  );
  f.calls.listRecords = 0;
  await mod.recomputeFrom(
    { daily: f.daily, rides: f.rides },
    "u1",
    "2026-12-05",
    now,
  );
  assert.equal(f.calls.listRecords, 0);
  assert.ok(f.lists.length > 0);
  for (const l of f.lists) assert.deepEqual(l, ["c"]);
  const row = f.rows.get("2026-12-05");
  assert.equal(row?.load, 50);
  assert.equal(row?.rideCount, 1);
  const g = rangeFakes(all);
  await mod.recomputeFrom(
    { daily: g.daily, rides: g.rides },
    "u1",
    "0000-01-01",
    now,
  );
  const want = g.rows.get("2026-12-05");
  assert.ok(Math.abs((row?.fitness ?? 0) - (want?.fitness ?? 99)) < 1e-9);
  assert.ok(Math.abs((row?.fatigue ?? 0) - (want?.fatigue ?? 99)) < 1e-9);
});

test("1635-S2 a Ride marked deleted zeroes its day without reading the others", async () => {
  assert.ok(mod);
  const all = [
    ride("a", "2026-11-30", 80),
    ride("b", "2026-12-02", 60),
    ride("c", "2026-12-05", 50),
  ];
  const f = rangeFakes(all);
  const now = Date.parse("2026-12-06T18:00:00Z");
  const deps = { daily: f.daily, rides: f.rides };
  await mod.recomputeFrom(deps, "u1", "0000-01-01", now);
  const before = f.rows.get("2026-12-04");
  all[2] = { ...ride("c", "2026-12-05", 50), deleted: true };
  f.calls.listRecords = 0;
  await mod.recomputeFrom(deps, "u1", "2026-12-05", now);
  assert.equal(f.calls.listRecords, 0);
  for (const d of ["2026-12-05", "2026-12-06"]) {
    assert.equal(f.rows.get(d)?.load, 0);
    assert.equal(f.rows.get(d)?.rideCount, 0);
  }
  assert.equal(f.rows.get("2026-12-04"), before);
});
