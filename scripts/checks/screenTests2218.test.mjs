import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { it } from "node:test";

const settings = JSON.parse(readFileSync("factory.settings.json", "utf8"));
const EXPECTED = [
  "scripts/shots/scenarios/",
  "e2e/screens/",
  "packages/web/src/screens/",
  "e2e/calendar-menu-2163.spec.ts",
  "e2e/calendar-ride-day-2192.spec.ts",
  "e2e/ride-1079-layout.spec.ts",
  "e2e/ride-controls-row.spec.ts",
  "e2e/ride-one-screen.spec.ts",
  "e2e/ride-profile-strip.spec.ts",
  "e2e/season-settings-style-1809.spec.ts",
  "packages/web/src/bottomMenu.test.tsx",
  "packages/web/src/rideControlsRow.test.tsx",
  "packages/web/src/rideHeader1159.test.tsx",
  "packages/web/src/rideHeaderKept1159.test.tsx",
  "packages/web/src/rideProfileStrip.test.tsx",
  "packages/web/src/seasonFormStyle1805.test.tsx",
  "packages/web/src/seasonSettingsStyle1809.test.tsx",
];

it("2218-S1 screenTests is exactly the named screen-only tests", () => {
  assert.deepEqual(settings.screenTests, EXPECTED);
});

it("2218-S2 screenTests entries are listed files or folders and protect other tests", () => {
  assert.ok(Array.isArray(settings.screenTests));
  const tracked = new Set(
    execFileSync("git", ["ls-files"], { encoding: "utf8" }).split("\n"),
  );
  const folders = settings.screenTests.filter((e) => e.endsWith("/"));
  for (const e of settings.screenTests.filter((e) => !e.endsWith("/"))) {
    assert.ok(!e.includes("*"), `${e} has a star`);
    assert.ok(tracked.has(e), `${e} is not tracked`);
  }
  for (const p of [
    "e2e/layout-sweep.spec.ts",
    "e2e/whats-new-2074.spec.ts",
    "packages/web/src/ridesOutbox1098.test.tsx",
    "packages/web/src/welcomeScreen.test.tsx",
  ]) {
    assert.ok(!settings.screenTests.includes(p), `${p} is an entry`);
    assert.ok(!folders.some((f) => p.startsWith(f)), `${p} under a folder`);
  }
});
