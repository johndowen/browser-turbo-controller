import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { startState } from "./startState.mjs";

test("1987-S1 seed false starts with only the season plan flag; default adds FTP and threshold heart rate", () => {
  assert.deepEqual(startState({ seed: false }).api.records.settings.settings, [
    { key: "seasonPlanAsked", value: true, at: 1 },
  ]);
  assert.deepEqual(startState({}).api.records.settings.settings, [
    { key: "seasonPlanAsked", value: true, at: 1 },
    { key: "ftp", value: 200, at: 1 },
    { key: "thresholdHeartRate", value: 170, at: 1 },
  ]);
});

test("2020-S3 the seeded start carries the fixture's Ride and the screens walk has no restore", () => {
  const fixture = JSON.parse(
    readFileSync(new URL("./fixture.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(startState({}).rides, [
    { id: "outdoor:1781506800000:serial-1", lines: fixture.rides[0].lines },
  ]);
  assert.deepEqual(startState({ seed: false }).rides, []);
  assert.deepEqual(startState({ signedOut: true, seed: false }).rides, []);
  const walk = readFileSync(new URL("../shots.mjs", import.meta.url), "utf8");
  for (const gone of ["Backup and restore", "Backup file", "Restored"])
    assert.ok(!walk.includes(gone), gone);
});

const fixture2105 = JSON.parse(
  readFileSync(new URL("./fixture.json", import.meta.url), "utf8"),
);
const core2105 = await import("../../packages/core/src/index.ts").catch(
  () => undefined,
);

test("2105-S1 the fixture's saved Ride summary and analysis are what the app computes from its lines", async () => {
  const ride = fixture2105.rides[0];
  const store = {
    ids: async () => [ride.id],
    read: async () => ride.lines,
    file: () => {
      throw new Error("unused");
    },
  };
  const [listed] = await core2105.listRides(store);
  const { id: _id, ...summary } = listed;
  assert.deepEqual(fixture2105.savedRide?.summary, summary);
  assert.deepEqual(
    fixture2105.savedRide?.analysis,
    core2105.analyseRide(ride.lines),
  );
});

test("2105-S2 the seeded start answers the Calendar list and the Rides records with the saved Ride", () => {
  const ride = fixture2105.rides[0];
  const s = fixture2105.savedRide;
  const id = core2105.importedServerId(ride.id);
  const row = {
    id,
    startedAt: s?.summary.startedAt,
    durationSeconds: s?.summary.durationSeconds,
    load: s?.summary.load,
    name: s?.summary.name,
    summary: s?.summary,
  };
  assert.deepEqual(startState({}).api.calendar, { rides: [row], plans: [] });
  assert.deepEqual(startState({}).api.records.rides.rides, [
    {
      id,
      startedAt: row.startedAt,
      durationSeconds: row.durationSeconds,
      load: row.load,
      source: "recorded",
      name: row.name,
      summary: row.summary,
      version: 1,
    },
  ]);
  const plan = {
    date: "2026-06-19",
    name: "Tempo",
    text: "- 10m 80%",
    load: 80,
  };
  assert.deepEqual(startState({ plans: [plan] }).api.calendar.plans, [plan]);
  assert.deepEqual(startState({ seed: false }).api.calendar, {
    rides: [],
    plans: [],
  });
});

test("2105-S3 the screenshot walk routes the Calendar, the Ride answers, deletes and plans", () => {
  const walk = readFileSync(new URL("../shots.mjs", import.meta.url), "utf8");
  for (const part of [
    "**/api/calendar**",
    "start.api.calendar",
    "analysis: fixture.savedRide.analysis",
    "hasPower: true",
    "lines: fixture.rides[0].lines",
    "DELETE",
    "records-plans",
  ])
    assert.ok(walk.includes(part), part);
});

test("2171-S1 the fixture's saved Ride carries a cadence list as long as its power list", () => {
  const fixture = JSON.parse(
    readFileSync(new URL("./fixture.json", import.meta.url), "utf8"),
  );
  const chart = fixture.savedRide.analysis.chart;
  assert.equal(chart.power.length, 1800);
  assert.ok(Array.isArray(chart.cadence));
  assert.equal(chart.cadence.length, chart.power.length);
});

test("2434-S4 the calendar-days scenario seeds plans and more Rides", () => {
  const file = new URL("./scenarios/calendar-days.json", import.meta.url);
  assert.ok(existsSync(file));
  const s = JSON.parse(readFileSync(file, "utf8"));
  const dates = s.plans.map((p) => p.date).sort();
  assert.equal(s.plans.length, 28);
  assert.equal(dates[0], "2026-06-02");
  assert.equal(dates[dates.length - 1], "2026-07-19");
  assert.ok(s.plans.some((p) => p.name.length >= 60));
  const state = startState(s);
  const rows = state.api.calendar.rides;
  assert.equal(rows.length, 8);
  assert.deepEqual(
    rows.slice(1),
    s.rides.map((r) => ({
      id: r.id,
      startedAt: r.summary.startedAt,
      durationSeconds: r.summary.durationSeconds,
      load: r.summary.load,
      name: r.summary.name,
      summary: r.summary,
    })),
  );
  assert.equal(state.api.records.rides.rides.length, 8);
  assert.equal(
    rows.filter(
      (r) => new Date(r.startedAt).toISOString().slice(0, 10) === "2026-06-04",
    ).length,
    2,
  );
  assert.deepEqual(s.steps, [{ click: "Calendar" }, { shot: "calendar-days" }]);
  assert.equal(startState({}).api.calendar.rides.length, 1);
});

test("2485-S4 the calendar-ride-chart scenario rides a ramp, a short interval and an outdoor Ride", () => {
  const file = "scripts/shots/scenarios/calendar-ride-chart.json";
  assert.ok(existsSync(file));
  const it = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(it.steps, [
    { click: "Calendar" },
    { shot: "calendar-ride-chart" },
  ]);
  const got = startState(it)
    .api.calendar.rides.slice(1)
    .map((r) => [
      r.id,
      r.startedAt,
      r.summary.outdoor,
      r.summary.blocks ?? null,
    ]);
  assert.deepEqual(
    got.map((g) => [g[0], g[1], g[2], g[3]?.length ?? null]),
    [
      ["shots-ride-ramp", 1781247600000, false, 14],
      ["shots-ride-short", 1781334000000, false, 7],
      ["shots-ride-outdoor", 1781424000000, true, null],
    ],
  );
  assert.deepEqual(got[0][3][0], {
    seconds: 1200,
    fromPercent: 40.3,
    toPercent: 69.6,
  });
  assert.deepEqual(got[1][3][6], {
    seconds: 300,
    fromPercent: 48.9,
    toPercent: 48.9,
  });
});
