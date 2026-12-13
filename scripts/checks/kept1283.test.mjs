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

describe("1283 kept", () => {
  it("1283-S4 the tests of files this ticket changes pass unedited", () => {
    run("packages/web", [
      "src/planWorkouts1324.test.tsx",
      "src/trainingCalendarScreen.test.tsx",
    ]);
    run("packages/core", [
      "src/trainingPlan1281.test.ts",
      "src/planWorkouts1324.test.ts",
    ]);
  });
});
