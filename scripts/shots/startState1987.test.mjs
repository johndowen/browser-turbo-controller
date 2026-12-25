import assert from "node:assert/strict";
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
