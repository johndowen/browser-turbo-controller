import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

const WEB = "packages/web/src/";
const vitestFiles = [
  "ridesBackup.test.ts",
  "ridesDelete.test.ts",
  "ridesImport.test.ts",
  "ridesIntervals.test.ts",
  "ridesModuleSync.test.ts",
  "ridesRecord.test.ts",
  "ridesDeleteKept1123.test.tsx",
  "calendarFirst1211.test.tsx",
  "workoutsAccount1196.test.tsx",
  "deviceStore.test.ts",
  "storageFailure.test.ts",
  "auth1180.test.tsx",
].map((f) => WEB + f);

describe("1330-S5 the kept tests", () => {
  it("1330-S5 the web tests pass under vitest", () => {
    const r = spawnSync("pnpm", ["exec", "vitest", "run", ...vitestFiles], {
      encoding: "utf8",
      timeout: WORLD_TEST_TIMEOUT_MS,
    });
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  });
  it("1330-S5 the data layer and storage rule tests pass under node:test", () => {
    const r = spawnSync(
      "pnpm",
      [
        "exec",
        "tsx",
        "--test",
        "scripts/checks/dataLayer.test.mjs",
        "scripts/checks/storageRules.test.mjs",
      ],
      { encoding: "utf8", timeout: WORLD_TEST_TIMEOUT_MS },
    );
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  });
});
