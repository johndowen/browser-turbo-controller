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

describe("1332 kept", () => {
  it("1332-S2 the tests of files this ticket changes pass", () => {
    run("packages/core", [
      "src/remote.test.ts",
      "src/remote.music.test.ts",
      "src/remoteHeartRate.test.ts",
    ]);
    run("packages/web", [
      "src/controlBarHeartRate.test.tsx",
      "src/rideControlsRow.test.tsx",
      "src/rideButtons1090.test.tsx",
      "src/ride1079.test.tsx",
      "src/remoteSlowConnect.test.tsx",
      "src/remoteMusic.test.tsx",
      "src/remoteReadouts.test.tsx",
      "src/remoteHeartRate.test.tsx",
    ]);
  });
});
