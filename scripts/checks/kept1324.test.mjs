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

describe("1324 kept", () => {
  it("1324-S8 the tests of files this ticket changes pass unedited", () => {
    run("packages/web", [
      "src/trainingCalendarScreen.test.tsx",
      "src/calendarProjected1049.test.tsx",
    ]);
    run("packages/core", ["src/trainingCalendar.test.ts"]);
  });

  it("1324-S9 calendarUploaded1191 passes within its time limits", () => {
    run("packages/web", ["src/calendarUploaded1191.test.tsx"]);
  });
});
