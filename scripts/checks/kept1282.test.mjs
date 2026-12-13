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

describe("1282 kept", () => {
  it("1282-S10 the library and Calendar tests pass unedited", () => {
    run("packages/core", [
      "src/library.test.ts",
      "src/plannedWorkouts.test.ts",
    ]);
    run("packages/web", ["src/trainingCalendarScreen.test.tsx"]);
  });
  it("1282-S11 the tests of the files this ticket changes pass unedited", () => {
    run("packages/core", [
      "src/trainingPlan1281.test.ts",
      "src/decoupling1279.test.ts",
      "src/library.test.ts",
    ]);
    run("packages/web", ["src/trainingGoal1281.test.tsx"]);
  });
});
