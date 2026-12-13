import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

const run = (files) =>
  spawnSync("pnpm", ["exec", "vitest", "run", ...files], {
    cwd: "packages/web",
    encoding: "utf8",
    timeout: WORLD_TEST_TIMEOUT_MS,
  });

describe("1302 kept", () => {
  it("1302-S7 the delete, menu and settings tests pass unedited", () => {
    const r = run([
      "src/deleteRide.test.ts",
      "src/rideMenu.test.tsx",
      "src/settingsLayout.test.tsx",
    ]);
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  });

  it("1302-S8 the tests that import the changed files pass unedited", () => {
    const r = run([
      "src/rideHistoryAccount1092.test.tsx",
      "src/calendarAccount1091.test.tsx",
      "src/rideCardMenu.test.tsx",
      "src/calendarDayMenu1033.test.tsx",
      "src/ridesScreens1122.test.tsx",
      "src/trainingBaseline1299.test.tsx",
      "src/rideFileMissing1289.test.ts",
      "src/ridesModuleSync.test.ts",
    ]);
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  });
});
