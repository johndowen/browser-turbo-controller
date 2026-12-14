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

describe("1336 kept", () => {
  it("1336-S3 the tests of files this ticket changes pass unedited", () => {
    run("packages/web", [
      "src/calendarUploaded1191.test.tsx",
      "src/workoutsAccount1196.test.tsx",
      "src/ridesOutbox1098.test.tsx",
      "src/ridesOutboxKept1098.test.tsx",
      "src/ridesModuleSync.test.ts",
    ]);
  });
});
