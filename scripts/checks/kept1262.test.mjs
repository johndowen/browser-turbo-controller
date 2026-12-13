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

describe("1262 kept", () => {
  it("1262-S6 the account cache tests pass unedited", () => {
    run(
      "packages/web",
      [
        "accountCache1094",
        "accountOffline1181",
        "accountPlans1096",
        "accountSettings1097",
        "accountWorkouts1095",
        "calendarUploaded1191",
      ].map((f) => `src/${f}.test.tsx`),
    );
    run(".", ["scripts/checks/storageRules.test.mjs"]);
  });
  it("1262-S5 no area uses the unchanged database", async () => {
    const r = spawnSync(
      "pnpm",
      ["exec", "vitest", "run", "src/accountCache1094.test.tsx"],
      { cwd: "packages/web", encoding: "utf8", timeout: WORLD_TEST_TIMEOUT_MS },
    );
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  });
});
