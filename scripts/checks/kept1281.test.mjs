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

describe("1281 kept", () => {
  it("1281-S13 the Calendar and Fitness tests pass unedited", () => {
    run(
      "packages/web",
      [
        "trainingCalendarScreen",
        "calendarProjected1049",
        "trainingBaseline1299",
        "trainingBaselineKept1299",
      ].map((f) => `src/${f}.test.tsx`),
    );
  });
  it("1281-S14 the core training tests pass unedited", () => {
    run("packages/core", [
      "src/trainingBaseline1299.test.ts",
      "src/trainingCalendar.test.ts",
    ]);
  });
  it("1281-S15 the ride and Ride File tests pass unedited", () => {
    run("packages/core", [
      "src/ride.test.ts",
      "src/rideFileResend1289.test.ts",
    ]);
  });
  it("1281-S16 the tests of the files this ticket changes pass unedited", () => {
    run("packages/core", ["src/fitness.test.ts"]);
  });
});
