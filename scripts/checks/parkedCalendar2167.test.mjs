import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const root = join(import.meta.dirname, "..", "..");
const W = "packages/web/src/";
const E = "e2e/";

const PAIRS = [
  [
    `${W}calendarGuide.test.tsx`,
    "empty state offers one primary Ride and one secondary Plan action",
  ],
  [
    `${W}calendarPlanAheadOrder1077.test.tsx`,
    "1077-S1 Plan ahead lists its weeks latest first",
  ],
  [`${W}calendarProjected1049.test.tsx`, "1049-S1"],
  [`${W}calendarProjected1049.test.tsx`, "1049-S3"],
  [`${W}calendarProjected1549.test.tsx`, "1549-S1"],
  [`${W}calendarProjected1549.test.tsx`, "1549-S2"],
  [`${W}calendarThisWeek1048.test.tsx`, "1048-S1"],
  [
    `${W}calendarThisWeek1048.test.tsx`,
    "1048-S3 narrow this week lists Friday",
  ],
  [
    `${W}calendarThisWeek1048.test.tsx`,
    "1048-S3 narrow Friday with a Planned Workout",
  ],
  [`${W}narrowCalendar.test.tsx`, "992-S1 narrow Weeks view"],
  [`${W}narrowCalendar.test.tsx`, "992-S1 wide Weeks view"],
  [`${W}narrowCalendar.test.tsx`, "992-S2"],
  [`${W}trainingCalendarScreen.test.tsx`, "shows the weekly plan summary"],
  [`${W}trainingCalendarScreen.test.tsx`, "labels a week Projected"],
  [
    `${W}trainingCalendarScreen.test.tsx`,
    "starts collapsed, still named Plan ahead",
  ],
  [
    `${W}trainingCalendarScreen.test.tsx`,
    "shows the days with their Plan buttons when open",
  ],
  [`${W}calendarDayMenu1033.test.tsx`, "1033-S1"],
  [`${W}calendarDayMenu1033.test.tsx`, "1033-S2"],
  [`${W}calendarToggle.test.tsx`, "has a Weeks / List toggle"],
  [
    `${W}calendarToggle.test.tsx`,
    "renders the List view as the History section",
  ],
  [`${W}calendarToggle.test.tsx`, "has Plan a Workout as a header icon"],
  [`${W}calendarToggle.test.tsx`, "has no explainer or legend disclosure"],
  [`${W}calendarToggle.test.tsx`, "starts with Plan ahead collapsed"],
  [`${W}rideCardMenu.test.tsx`, "1007-S1"],
  [`${W}rideCardMenu.test.tsx`, "1007-S2"],
  [`${W}rideCardMenu.test.tsx`, "1007-S3"],
  [`${W}rideCardMenu.test.tsx`, "1007-S4"],
  [`${W}calendarWeeks.test.tsx`, "1006-S1"],
  [`${W}calendarWeeks.test.tsx`, "1006-S4"],
  [`${E}ride-card-menu.spec.ts`, "1007-S1"],
  [`${E}ride-card-menu.spec.ts`, "1007-S3"],
  [`${E}ride-card-menu.spec.ts`, "1007-S2"],
  [`${E}ride-card-menu.spec.ts`, "1007-S4"],
  [
    `${E}remaining-screens-layout.spec.ts`,
    "Calendar: Weeks and List, compact heading, Plan ahead collapsed then open",
  ],
];

const SCENARIOS = [
  "calendar-day-sync",
  "calendar-no-ftp",
  "calendar-projected-account",
  "calendar-ride-menu",
  "calendar-ride-menu-delete",
  "calendar-synced-indoor",
  "calendar-today-suggestions",
];

const namesIn = (path) => {
  if (!existsSync(join(root, path))) return [];
  const text = readFileSync(join(root, path), "utf8");
  return [...text.matchAll(/\b(?:it|test)\(\s*["'`]([^"'`]+)/g)].map(
    (m) => m[1],
  );
};

const parkedPath = (path) =>
  path.replace(/^(packages\/web\/src|e2e)\/(.*)$/, "$1/parked/$2.parked");

test("2167-S1 each of the 34 old Calendar look tests is in its parked copy once and no longer in its file", () => {
  assert.equal(PAIRS.length, 34);
  for (const [path, name] of PAIRS) {
    const original = namesIn(path).filter((n) => n.startsWith(name));
    assert.deepEqual(original, [], `${path} still has "${name}"`);
    const parked = namesIn(parkedPath(path)).filter((n) => n.startsWith(name));
    assert.equal(
      parked.length,
      1,
      `${parkedPath(path)} holds "${name}" ${parked.length} times`,
    );
  }
});

test("2167-S2 the seven old Calendar shot scenarios are parked byte for byte", () => {
  const dir = join(root, "scripts/shots/scenarios");
  const listed = readdirSync(dir);
  for (const name of SCENARIOS) {
    assert.ok(!listed.includes(`${name}.json`), `${name}.json is still listed`);
    const parked = join(dir, "parked", `${name}.json.parked`);
    assert.ok(existsSync(parked), `${name}.json.parked is missing`);
    const original = execFileSync(
      "git",
      ["show", `origin/main:scripts/shots/scenarios/${name}.json`],
      { cwd: root, maxBuffer: 1 << 24 },
    );
    assert.ok(
      readFileSync(parked).equals(original),
      `${name} differs from origin/main`,
    );
  }
});
