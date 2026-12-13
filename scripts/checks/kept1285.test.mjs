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

describe("1285 kept", () => {
  it("1285-S4 the tests of files this ticket changes pass unedited", () => {
    run("packages/web", [
      "src/trainingCalendarScreen.test.tsx",
      "src/planWorkouts1324.test.tsx",
      "src/calendarThisWeek1048.test.tsx",
      "src/calendarToggle.test.tsx",
      "src/calendarWeeks.test.tsx",
      "src/narrowCalendar.test.tsx",
      "src/planningScreen.test.tsx",
      "src/calendarJustFinished1044.test.tsx",
      "src/calendarDayMenu1033.test.tsx",
      "src/accountFitness1093.test.tsx",
      "src/fitnessCalendarAgree.test.tsx",
      "src/singleFitness1203.test.tsx",
    ]);
  });
});
