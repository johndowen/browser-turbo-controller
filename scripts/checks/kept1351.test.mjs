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

describe("1351 kept", () => {
  it("1351-S5 the tests of files this ticket changes pass unedited", () => {
    run("packages/web", [
      "src/rideLayout.test.tsx",
      "src/askFinish1339.test.tsx",
      "src/autoPause1338.test.tsx",
      "src/ride1079.test.tsx",
      "src/finishConfirm1101.test.tsx",
      "src/startLabel1332.test.tsx",
      "src/rideHeaderKept1159.test.tsx",
    ]);
  });
});
