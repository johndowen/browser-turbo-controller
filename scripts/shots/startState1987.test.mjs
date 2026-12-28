import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
