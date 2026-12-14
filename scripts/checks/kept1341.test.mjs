import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

describe("1341 kept", () => {
  it("1341-S3 the tests of files this ticket changes pass unedited", () => {
    const r = spawnSync(
      "pnpm",
      [
        "exec",
        "vitest",
        "run",
        "src/areaStores1301.test.ts",
        "src/deviceStore.test.ts",
        "src/accountCache1094.test.tsx",
        "src/accountCacheKept1094.test.tsx",
        "src/accountOffline1181.test.tsx",
        "src/answersFresh1184.test.tsx",
        "src/calendarFirst1211.test.tsx",
        "src/signedOutGate1346.test.ts",
        "src/signedOutGateRest1346.test.tsx",
      ],
      { cwd: "packages/web", encoding: "utf8", timeout: WORLD_TEST_TIMEOUT_MS },
    );
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  });
});
