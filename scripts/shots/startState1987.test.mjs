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
