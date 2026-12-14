import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

describe("1315 kept", () => {
  it("1315-S2 the tests of files this ticket changes pass unedited", () => {
    const r = spawnSync(
      "pnpm",
      [
        "exec",
        "vitest",
        "run",
        "src/ridesOutbox1098.test.tsx",
        "src/ridesOutboxKept1098.test.tsx",
        "src/syncReliability.test.ts",
        "src/syncRunner1130.test.ts",
        "src/syncPanel.test.tsx",
        "src/answersFresh1184.test.tsx",
        "src/accountCache1094.test.tsx",
        "src/accountOffline1181.test.tsx",
        "src/calendarUploaded1191.test.tsx",
        "src/rideFileMissing1289.test.ts",
        "src/ridesBackup.test.ts",
        "src/ridesDelete.test.ts",
        "src/ridesDeleteKept1123.test.tsx",
        "src/ridesImport.test.ts",
        "src/ridesIntervals.test.ts",
        "src/ridesModuleSync.test.ts",
        "src/ridesRecord.test.ts",
        "src/trainingBaseline1299.test.tsx",
        "src/uploadChip1336.test.tsx",
        "src/auth1180.test.tsx",
        "src/browserOwner1341.test.tsx",
        "src/calendarFirst1211.test.tsx",
      ],
      { cwd: "packages/web", encoding: "utf8", timeout: WORLD_TEST_TIMEOUT_MS },
    );
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    const n = spawnSync(
      "node",
      [
        "--test",
        "scripts/checks/dataLayer.test.mjs",
        "scripts/checks/storageRules.test.mjs",
      ],
      { encoding: "utf8", timeout: WORLD_TEST_TIMEOUT_MS },
    );
    assert.equal(n.status, 0, `${n.stdout}\n${n.stderr}`);
  });
});
