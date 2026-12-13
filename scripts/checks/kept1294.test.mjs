import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

const CORE = ["trainingCalendar.test.ts", "calc.test.ts"].map(
  (f) => `src/${f}`,
);
const WEB = [
  "fitnessBests.test.tsx",
  "fitnessCalendarAgree.test.tsx",
  "fitnessTooltip.test.tsx",
  "accountFitness1093.test.tsx",
  "singleFitness1203.test.tsx",
  "calendarWeeks.test.tsx",
  "trainingCalendarScreen.test.tsx",
  "ridesModuleSync.test.ts",
  "syncReliability.test.ts",
].map((f) => `src/${f}`);

const run = (cwd, args) => {
  const r = spawnSync("pnpm", ["exec", ...args], {
    cwd,
    encoding: "utf8",
    timeout: WORLD_TEST_TIMEOUT_MS,
  });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
};

describe("1294 kept", () => {
  it("1294-S11 zoneOf puts the zone limits where they were", () => {
    run("packages/core", ["vitest", "run", "src/calc.test.ts"]);
  });
  it("1294-S12 the tests of the changed files pass unedited", () => {
    run("packages/core", ["vitest", "run", ...CORE]);
    run("packages/web", ["vitest", "run", ...WEB]);
  });
});
