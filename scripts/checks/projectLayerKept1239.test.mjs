import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";

describe("1239-S18 the other project-layer rule tests", () => {
  it("1239-S18 pass under vitest", () => {
    const r = spawnSync(
      "pnpm",
      [
        "exec",
        "vitest",
        "run",
        "scripts/checks/dataLayer.test.mjs",
        "scripts/checks/reloadRule.test.mjs",
        "scripts/checks/riderSettingsRule.test.mjs",
        "scripts/checks/storageRules.test.mjs",
      ],
      { encoding: "utf8", timeout: 50000 },
    );
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  });
});
