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

describe("1346 kept", () => {
  it("1346-S13 the tests of files this ticket changes pass unedited", () => {
    run("packages/web", [
      "src/calendarFirst1211.test.tsx",
      "src/importFitNoWait.test.tsx",
      "src/welcomeScreen.test.tsx",
      "src/auth1180.test.tsx",
      "src/settingsSignIn1157.test.tsx",
      "src/accountOffline1181.test.tsx",
    ]);
  });
});
