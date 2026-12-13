import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

const run = (cwd, files) => {
  const r = spawnSync("pnpm", ["exec", "vitest", "run", ...files], {
    cwd,
    encoding: "utf8",
    timeout: WORLD_TEST_TIMEOUT_MS,
  });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
};

const WEB = [
  "fitnessBests",
  "fitnessTooltip",
  "fitnessCalendarAgree",
  "singleFitness1203",
  "weakestArea1243",
  "accountFitness1093",
  "calendarWeeks",
].map((f) => `src/${f}.test.tsx`);

describe("1279 kept", () => {
  it("1279-S4 the tests of the changed files pass unedited", () => {
    run("packages/web", WEB);
    run("packages/core", ["src/fitness.test.ts", "src/powerBests.test.ts"]);
  });
  it("1279-S9 the ride and rideFile tests pass unedited", () => {
    run("packages/core", [
      "src/ride.test.ts",
      "src/ridesModule.test.ts",
      "src/ridesModuleBackfill.test.ts",
    ]);
  });
});
