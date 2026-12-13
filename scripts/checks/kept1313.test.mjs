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
  "answersFresh1184.test.tsx",
  "areaStores1301.test.ts",
  "takeover1304.test.ts",
  "accountOffline1181.test.tsx",
  "accountSettings1097.test.tsx",
  "accountIdentity1266.test.ts",
].map((f) => `src/${f}`);

describe("1313 kept", () => {
  it("1313-S4 the listed tests pass unedited", () => {
    const r = spawnSync("pnpm", ["exec", "vitest", "run", ...WEB], {
      cwd: "packages/web",
      encoding: "utf8",
      timeout: WORLD_TEST_TIMEOUT_MS,
    });
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    const s = spawnSync(
      "pnpm",
      [
        "exec",
        "vitest",
        "run",
        "scripts/checks/dataLayer.test.mjs",
        "scripts/checks/storageRules.test.mjs",
      ],
      { encoding: "utf8", timeout: WORLD_TEST_TIMEOUT_MS },
    );
    assert.equal(s.status, 0, `${s.stdout}\n${s.stderr}`);
    const t = spawnSync(
      "pnpm",
      ["exec", "tsx", "--test", "scripts/checks/storageAreas1301.test.mjs"],
      { encoding: "utf8", timeout: WORLD_TEST_TIMEOUT_MS },
    );
    assert.equal(t.status, 0, `${t.stdout}\n${t.stderr}`);
  });
});
