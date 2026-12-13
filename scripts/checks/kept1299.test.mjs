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

describe("1299 kept", () => {
  it("1299-S13 the tests of the changed files pass unedited", () => {
    run(
      "packages/web",
      [
        "singleFitness1203",
        "fitnessBests",
        "fitnessCalendarAgree",
        "fitnessTooltip",
        "startingFitness1169",
        "accountFitness1093",
      ].map((f) => `src/${f}.test.tsx`),
    );
    run("packages/core", ["src/decoupling1279.test.ts"]);
  });
});
