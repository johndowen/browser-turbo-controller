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

type Ride = import("./rideRecords.js").RideRecord;
const recompute = async (
  stored: DailyFitnessRow[],
  rideAt: { at: string; load: number }[],
  from: string,
  now: string,
) => {
  const mod = await import("./dailyFitness.js");
  const rows = [...stored];
  const daily: DailyFitnessDb = {
    range: async () => rows,
    before: async (_u, day) =>
      [...rows].reverse().find((x) => x.day < day) ?? null,
    count: async () => rows.length,
    replaceFrom: async (_u, day, next) => {
      rows.splice(0, rows.length, ...rows.filter((x) => x.day < day), ...next);
    },
  };
  const records = rideAt.map(
    (r, i): Ride => ({
      id: `r${i}`,
      startedAt: Date.parse(r.at),
      durationSeconds: 3600,
      load: r.load,
      source: "app",
      name: "Ride",
      version: 1,
      deleted: false,
      pointer: `rides/u1/r${i}.records.json.gz`,
    }),
  );
  await mod.recomputeFrom(
    { daily, rides: { ...rides, listRecords: async () => records } },
    "u1",
    from,
    Date.parse(now),
  );
  return (d: string) => rows.find((x) => x.day === d);
};
const row = (day: string, load: number): DailyFitnessRow => ({
  day,
  load,
  rideCount: load > 0 ? 1 : 0,
  durationSeconds: 0,
  distanceMeters: 0,
  fitness: 70,
  fatigue: 60,
  form: 10,
});

test("1555-S1 the stored day before is carried on without decaying it twice", async () => {
  const at = await recompute(
    [row("2026-12-11", 0)],
    [{ at: "2026-12-12T18:00:00Z", load: 60 }],
    "2026-12-12",
    "2026-12-12T20:00:00Z",
  );
  near(at("2026-12-12")?.fitness, 70 * k42 + 60 * (1 - k42));
  near(at("2026-12-12")?.fatigue, 60 * k7 + 60 * (1 - k7));
  near(at("2026-12-11")?.fitness, 70);
  near(at("2026-12-11")?.fatigue, 60);
});

test("1555-S2 the day before's load is not counted again", async () => {
  const at = await recompute(
    [row("2026-12-11", 50)],
    [
      { at: "2026-12-11T18:00:00Z", load: 50 },
      { at: "2026-12-13T18:00:00Z", load: 40 },
    ],
    "2026-12-13",
    "2026-12-13T20:00:00Z",
  );
  near(at("2026-12-12")?.fitness, 70 * k42);
  near(at("2026-12-12")?.fatigue, 60 * k7);
  near(at("2026-12-13")?.fitness, 70 * k42 ** 2 + 40 * (1 - k42));
  near(at("2026-12-13")?.fatigue, 60 * k7 ** 2 + 40 * (1 - k7));
});

const fitnessModule = await import("./dailyFitness.js");
const fitnessWorld = () => {
  const stored: DailyFitnessRow[] = [
    {
      day: "2026-12-12",
      load: 60,
      rideCount: 1,
      durationSeconds: 3600,
      distanceMeters: 0,
      fitness: 70,
      fatigue: 60,
      form: 10,
    },
  ];
  const calls = { list: 0, replace: 0 };
  const daily: DailyFitnessDb = {
    range: async (_u, from, to) =>
      stored.filter((x) => x.day >= from && x.day <= to),
    before: async (_u, day) =>
      [...stored].reverse().find((x) => x.day < day) ?? null,
    count: async () => stored.length,
    replaceFrom: async (_u, day, rows) => {
      calls.replace++;
      const keep = stored.filter((x) => x.day < day);
      stored.length = 0;
      stored.push(...keep, ...rows);
    },
  };
  const ridesDb: Rides = {
    ...rides,
    listRecords: async () => {
      calls.list++;
      return [
        {
          id: "r1",
          startedAt: Date.parse("2026-12-12T18:00:00Z"),
          durationSeconds: 3600,
          load: 60,
          source: "app",
          name: "Ride",
          version: 1,
          pointer: "p",
          deleted: false,
        },
      ];
    },
  };
  return { daily, ridesDb, calls };
};
const askFitness = (w: ReturnType<typeof fitnessWorld>) =>
  fitnessModule.handleFitness(
    {
      method: "GET",
      authorization: "Bearer a",
      query: {},
      now: Date.parse("2026-12-19T12:00:00Z"),
    },
    { auth, daily: w.daily, rides: w.ridesDb },
  );
interface Day {
  date: string;
  load: number;
  fitness: number;
  fatigue: number;
}
const daysOf = (r: { body: unknown }): Day[] => {
  const parsed: { days?: Day[] } = JSON.parse(JSON.stringify(r.body));
  return parsed.days ?? [];
};

test("1556-S1 stored days are carried on to today", async () => {
  const days = daysOf(await askFitness(fitnessWorld()));
  assert.equal(days.length, 8);
  const last = days[days.length - 1];
  assert.equal(last?.date, "2026-12-19");
  assert.equal(last?.load, 0);
  near(last?.fitness, 70 * k42 ** 7);
  near(last?.fatigue, 60 * k7 ** 7);
  assert.equal(days[0]?.fitness, 70);
  assert.equal(days[0]?.fatigue, 60);
});

test("1556-S2 a second read works nothing out again", async () => {
  const w = fitnessWorld();
  const first = daysOf(await askFitness(w));
  const list = w.calls.list;
  const replace = w.calls.replace;
  const second = daysOf(await askFitness(w));
  assert.equal(first[first.length - 1]?.date, "2026-12-19");
  assert.deepEqual(second, first);
  assert.equal(w.calls.list, list);
  assert.equal(w.calls.replace, replace);
});

const sinceFixture = async (storedEnd: string, since: string) => {
  const NOW = Date.parse("2026-12-20T12:00:00Z");
  const { handleFitness } = await import("./dailyFitness.js");
  const end = Date.parse(`${storedEnd}T00:00:00Z`);
  const stored: DailyFitnessRow[] = Array.from({ length: 60 }, (_, i) => ({
    day: new Date(end - (59 - i) * 86_400_000).toISOString().slice(0, 10),
    load: 0,
    rideCount: 0,
    durationSeconds: 0,
    distanceMeters: 0,
    fitness: 50,
    fatigue: 40,
    form: 10,
  }));
  let rowsRead = 0;
  const daily: DailyFitnessDb = {
    range: async (_u, from, to) => {
      const r = stored.filter((x) => x.day >= from && x.day <= to);
      rowsRead += r.length;
      return r;
    },
    before: async (_u, day) => {
      const r = stored.filter((x) => x.day < day).pop() ?? null;
      rowsRead += r ? 1 : 0;
      return r;
    },
    count: async () => stored.length,
    replaceFrom: async () => {},
  };
  const ride = {
    id: "r1",
    startedAt: NOW - 3_600_000,
    durationSeconds: 3600,
    load: 50,
    source: "app",
    name: "r",
    version: 1,
    deleted: false,
    pointer: "p",
  };
  const rides: Rides = {
    listRecords: async () => [ride],
    getRecord: async () => null,
    putRecord: async () => {},
  };
  const reply = await handleFitness(
    {
      method: "GET",
      authorization: "Bearer a",
      query: { since },
      now: NOW,
    },
    { auth, rides, daily },
  );
  return { reply, rowsRead };
};

test("1589-S1 a Rider already told about today gets no days and reads no rows", async () => {
  const { reply, rowsRead } = await sinceFixture("2026-12-20", "2026-12-20");
  assert.deepEqual(JSON.parse(JSON.stringify(reply.body)).days, []);
  assert.equal(rowsRead, 0);
});

test("1589-S2 only the day after the one named is sent, from one row read", async () => {
  const { reply, rowsRead } = await sinceFixture("2026-12-19", "2026-12-19");
  const days: { date: string; load: number }[] = JSON.parse(
    JSON.stringify(reply.body),
  ).days;
  assert.equal(days.length, 1);
  assert.equal(days[0]?.date, "2026-12-20");
  assert.equal(days[0]?.load, 50);
  assert.equal(rowsRead, 1);
});

test("1589-S4 a since that is not a date answers 400", async () => {
  const { reply } = await sinceFixture("2026-12-20", "yesterday");
  assert.equal(reply.status, 400);
  assert.deepEqual(reply.body, { error: "Bad date range." });
});

test("1589-S3 the Vercel function and the worker pass since to handleFitness", async () => {
  const { readFile } = await import("node:fs/promises");
  const vercel = await readFile(
    new URL("../fitness.ts", import.meta.url),
    "utf8",
  );
  const worker = await readFile(
    new URL("../../cloud/cloudflare/worker.ts", import.meta.url),
    "utf8",
  );
  assert.match(vercel, /since: one\(req\.query\.since\)/);
  assert.match(worker, /since: param\(request, "since"\)/);
});

const week1592 = async (lastDay: string, now: number) => {
  const { projectThisWeek } = await import("./dailyFitness.js");
  const stored: DailyFitnessRow[] = [];
  for (let i = 59; i >= 0; i--) {
    const d = new Date(Date.parse(`${lastDay}T00:00:00Z`) - i * 86_400_000)
      .toISOString()
      .slice(0, 10);
    stored.push({
      day: d,
      load: 10,
      rideCount: 1,
      durationSeconds: 0,
      distanceMeters: 0,
      fitness: 50,
      fatigue: 40,
      form: 10,
    });
  }
  let rowsRead = 0;
  const daily: DailyFitnessDb = {
    range: async (_u, from, to) => {
      const r = stored.filter((x) => x.day >= from && x.day <= to);
      rowsRead += r.length;
      return r;
    },
    before: async (_u, day) => {
      const r = stored.filter((x) => x.day < day).pop() ?? null;
      rowsRead += r ? 1 : 0;
      return r;
    },
    count: async () => stored.length,
    replaceFrom: async () => {},
  };
  const result = await projectThisWeek(daily, "u1", [], now);
  return { result, rowsRead };
};

test("1592-S1 this week reads only this week's stored days", async () => {
  const { result, rowsRead } = await week1592(
    "2026-12-20",
    Date.parse("2026-12-20T12:00:00Z"),
  );
  assert.deepEqual(result, {
    weekStart: "2026-12-14",
    plannedLoad: 0,
    riddenLoad: 70,
    day: "2026-12-20",
    fitness: 50,
    fatigue: 40,
    form: 10,
  });
  assert.equal(rowsRead, 7);
});

test("1592-S2 a week with no stored day reads one row before it", async () => {
  const { result, rowsRead } = await week1592(
    "2026-12-12",
    Date.parse("2026-12-16T12:00:00Z"),
  );
  assert.equal(result?.weekStart, "2026-12-14");
  assert.equal(result?.plannedLoad, 0);
  assert.equal(result?.riddenLoad, 0);
  assert.equal(result?.day, "2026-12-20");
  near(result?.fitness, 50 * Math.exp(-8 / 42));
  near(result?.fatigue, 40 * Math.exp(-8 / 7));
  assert.equal(rowsRead, 1);
});

test("1643-S1 days after a named day include stored days not newly worked out", async () => {
  const { reply, rowsRead } = await sinceFixture("2026-12-19", "2026-12-17");
  assert.equal(reply.status, 200);
  const days: { date: string; load: number }[] = JSON.parse(
    JSON.stringify(reply.body),
  ).days;
  assert.deepEqual(
    days.map((d) => d.date),
    ["2026-12-18", "2026-12-19", "2026-12-20"],
  );
  assert.equal(days.find((d) => d.date === "2026-12-20")?.load, 50);
  assert.equal(rowsRead, 3);
});

interface Day {
  date: string;
  fitness: number;
  fatigue: number;
  form: number;
}
const formWorld = async () => {
  const { handleFitness, recomputeFrom } = await import("./dailyFitness.js");
  const { fitnessSeries } = await import("@turbo/core");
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
  const held = [mk("a", "2026-09-05", 80)];
  let stored: DailyFitnessRow[] = [];
  const noRanges: number[] = [];
  const calls = { listRecords: 0, replaceFrom: 0, listRange: noRanges };
  const daily: DailyFitnessDb = {
    range: async (_u, from, to) =>
      stored.filter((x) => x.day >= from && x.day <= to),
    before: async (_u, day) => stored.filter((x) => x.day < day).pop() ?? null,
    count: async () => stored.length,
    replaceFrom: async (_u, from, rows) => {
      calls.replaceFrom++;
      stored = [...stored.filter((x) => x.day < from), ...rows];
    },
  };
  const rideDb: Rides = {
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
  const settings: import("./settingRecords.js").SettingRecordsDb = {
    list: async () => [
      {
        key: "startingForm",
        value: JSON.stringify({
          fitness: 60,
          fatigue: 50,
          asOf: "2026-09-01",
        }),
        at: 0,
      },
    ],
    put: async () => {},
  };
  const ask = async (since: string | undefined, now: string) => {
    calls.listRecords = 0;
    calls.replaceFrom = 0;
    calls.listRange = [];
    const reply = await handleFitness(
      {
        method: "GET",
        authorization: "Bearer a",
        query: since === undefined ? {} : { since },
        now: Date.parse(now),
      },
      { auth, rides: rideDb, daily, settings },
    );
    const parsed: { days: Day[] } = JSON.parse(JSON.stringify(reply.body));
    return {
      status: reply.status,
      days: parsed.days,
      calls: { ...calls, listRange: [...calls.listRange] },
    };
  };
  return {
    ask,
    held,
    mk,
    fitnessSeries,
    rewrite: () =>
      recomputeFrom(
        { daily, rides: rideDb },
        "u1",
        "2026-09-01",
        Date.parse("2026-09-10T12:00:00Z"),
      ),
  };
};
const NOON10 = "2026-09-10T12:00:00Z";
const close = (a: number | undefined, b: number | undefined) =>
  assert.ok(
    a !== undefined && b !== undefined && Math.abs(a - b) < 1e-9,
    `${a} vs ${b}`,
  );

test("1667-S1 a Rider told about today with a starting Fitness gets no days and reads no Rides", async () => {
  const w = await formWorld();
  await w.ask(undefined, NOON10);
  const r = await w.ask("2026-09-10", NOON10);
  assert.equal(r.status, 200);
  assert.deepEqual(r.days, []);
  assert.equal(r.calls.listRecords, 0);
  assert.equal(r.calls.replaceFrom, 0);
});

test("1667-S2 the one day after the named day comes from the stored days with a starting Fitness", async () => {
  const w = await formWorld();
  const first = await w.ask(undefined, NOON10);
  const r = await w.ask("2026-09-09", NOON10);
  assert.equal(r.days.length, 1);
  assert.equal(r.days[0]?.date, "2026-09-10");
  const f = first.days.find((d) => d.date === "2026-09-10");
  close(r.days[0]?.fitness, f?.fitness);
  close(r.days[0]?.fatigue, f?.fatigue);
  close(r.days[0]?.form, f?.form);
  assert.equal(r.calls.listRecords, 0);
  assert.equal(r.calls.replaceFrom, 0);
});

test("1667-S3 a newer Ride is worked out from the newest stored day with a starting Fitness", async () => {
  const w = await formWorld();
  await w.ask(undefined, NOON10);
  w.held.push(w.mk("b", "2026-09-11", 40));
  const r = await w.ask("2026-09-10", "2026-09-11T12:00:00Z");
  assert.equal(r.calls.listRecords, 0);
  assert.equal(r.calls.replaceFrom, 1);
  assert.deepEqual(r.calls.listRange, [Date.parse("2026-09-11T00:00:00Z")]);
  assert.equal(r.days.length, 1);
  assert.equal(r.days[0]?.date, "2026-09-11");
  const want = w
    .fitnessSeries({
      loads: new Map([
        ["2026-09-05", 80],
        ["2026-09-11", 40],
      ]),
      start: { date: "2026-09-01", fitness: 60, fatigue: 50 },
      finalDay: "2026-09-11",
    })
    .pop();
  close(r.days[0]?.fitness, want?.fitness);
  close(r.days[0]?.fatigue, want?.fatigue);
});

test("1667-S4 days rewritten without the starting Fitness are worked out again once", async () => {
  const w = await formWorld();
  await w.ask(undefined, NOON10);
  w.held.push(w.mk("c", "2026-09-01", 30));
  await w.rewrite();
  const r = await w.ask("2026-09-09", NOON10);
  assert.equal(r.calls.listRecords, 1);
  assert.equal(r.days.length, 1);
  assert.equal(r.days[0]?.date, "2026-09-10");
  const want = w
    .fitnessSeries({
      loads: new Map([
        ["2026-09-01", 30],
        ["2026-09-05", 80],
      ]),
      start: { date: "2026-09-01", fitness: 60, fatigue: 50 },
      finalDay: "2026-09-10",
    })
    .pop();
  close(r.days[0]?.fitness, want?.fitness);
  close(r.days[0]?.fatigue, want?.fatigue);
  const again = await w.ask("2026-09-09", NOON10);
  assert.equal(again.calls.listRecords, 0);
  assert.equal(again.calls.replaceFrom, 0);
});
