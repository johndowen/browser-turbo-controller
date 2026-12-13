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

describe("1328 kept", () => {
  it("1328-S7 the tests of files this ticket changes pass unedited", () => {
    run("packages/web", [
      "src/ftpRetest1318.test.tsx",
      "src/fitnessBests.test.tsx",
      "src/weakestArea1243.test.tsx",
      "src/trainingBaseline1299.test.tsx",
      "src/trainingBaselineKept1299.test.tsx",
      "src/calendarWeeks.test.tsx",
      "src/singleFitness1203.test.tsx",
      "src/accountFitness1093.test.tsx",
      "src/fitnessCalendarAgree.test.tsx",
      "src/trainingCalendarScreen.test.tsx",
      "src/calendarProjected1049.test.tsx",
    ]);
    run("packages/core", ["src/ftpRetest1318.test.ts"]);
  });
});
