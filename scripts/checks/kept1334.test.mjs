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

describe("1334 kept", () => {
  it("1334-S5 the existing tests of files this ticket changes pass unedited", () => {
    run("packages/core", [
      "src/devices.test.ts",
      "src/devicesOwner.test.ts",
      "src/deviceContract.test.ts",
      "src/sensors.test.ts",
      "src/ride.test.ts",
      "src/recovery.test.ts",
    ]);
    run("packages/web", [
      "src/recoveredRide.test.ts",
      "src/rideStrap.test.ts",
      "src/devices.test.tsx",
      "src/askFinish1339.test.tsx",
      "src/autoPause1338.test.tsx",
      "src/calendarJustFinished1044.test.tsx",
      "src/finishConfirm1101.test.tsx",
      "src/finishOverChart1198.test.tsx",
      "src/gaugeLapLeft1041.test.tsx",
      "src/preRideSummary.test.tsx",
      "src/ride1079.test.tsx",
      "src/rideHeader1159.test.tsx",
      "src/rideHeaderKept1159.test.tsx",
      "src/rideLaps1202.test.tsx",
      "src/rideLayout.test.tsx",
      "src/rideMusicButton1100.test.tsx",
      "src/startLabel1332.test.tsx",
    ]);
  });
});
