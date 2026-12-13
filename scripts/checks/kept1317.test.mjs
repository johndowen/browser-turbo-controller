import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

const WEB = [
  "ridesBackup.test.ts",
  "ridesDelete.test.ts",
  "ridesImport.test.ts",
  "ridesIntervals.test.ts",
  "ridesModuleSync.test.ts",
  "ridesRecord.test.ts",
  "ridesDeleteKept1123.test.tsx",
  "calendarFirst1211.test.tsx",
  "calendarUploaded1191.test.tsx",
  "workoutsAccount1196.test.tsx",
  "deviceStore.test.ts",
  "storageFailure.test.ts",
  "auth1180.test.tsx",
].map((f) => `packages/web/src/${f}`);

describe("1317-S5 the tests of the files this change touches", () => {
  it("1317-S5 pass unedited", () => {
    const r = spawnSync(
      "pnpm",
      [
        "exec",
        "vitest",
        "run",
        ...WEB,
        "scripts/checks/dataLayer.test.mjs",
        "scripts/checks/storageRules.test.mjs",
      ],
      { encoding: "utf8", timeout: WORLD_TEST_TIMEOUT_MS },
    );
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  });
});
