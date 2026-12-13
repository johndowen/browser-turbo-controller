import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

describe("1304 kept", () => {
  it("1304-S4 the storage tests pass unedited", () => {
    const r = spawnSync(
      "pnpm",
      [
        "exec",
        "vitest",
        "run",
        "src/deviceStore.test.ts",
        "src/storageFailure.test.ts",
        "src/answersFresh1184.test.tsx",
        "src/calendarUploaded1191.test.tsx",
        "src/areaStores1301.test.ts",
      ],
      { cwd: "packages/web", encoding: "utf8", timeout: WORLD_TEST_TIMEOUT_MS },
    );
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    const s = spawnSync(
      "pnpm",
      ["exec", "tsx", "--test", "scripts/checks/storageRules.test.mjs"],
      { encoding: "utf8", timeout: WORLD_TEST_TIMEOUT_MS },
    );
    assert.equal(s.status, 0, `${s.stdout}\n${s.stderr}`);
  });
});
