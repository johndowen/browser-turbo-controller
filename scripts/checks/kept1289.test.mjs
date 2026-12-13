import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

const SERVER = [
  "api/_lib/rideRecords.test.ts",
  "api/_lib/rideRecordsBackfill1058.test.ts",
  "api/_lib/rideRecordsSameSummary.test.ts",
  "api/_lib/recordsChanges.test.ts",
  "api/_lib/recordsSync.test.ts",
  "api/_lib/rideFileKept1289.test.ts",
];
const CORE = [
  "ridesModule.test.ts",
  "ridesModuleBackfill.test.ts",
  "ridesModuleSummary.test.ts",
  "recordsSummaryless1052.test.ts",
].map((f) => `src/${f}`);
const WEB = [
  "ridesBackup.test.ts",
  "ridesDelete.test.ts",
  "ridesImport.test.ts",
  "ridesIntervals.test.ts",
  "ridesModuleSync.test.ts",
  "ridesRecord.test.ts",
  "syncReliability.test.ts",
  "ridesOutbox1098.test.tsx",
  "ridesOutboxKept1098.test.tsx",
].map((f) => `src/${f}`);

const run = (cwd, args) => {
  const r = spawnSync("pnpm", ["exec", ...args], {
    cwd,
    encoding: "utf8",
    timeout: WORLD_TEST_TIMEOUT_MS,
  });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
};

describe("1289 kept", () => {
  it("1289-S15 the tests of the changed files pass unedited", () => {
    run("packages/server", ["tsx", "--test", ...SERVER]);
  });
  it("1289-S8 the tests of the changed files pass (also 1289-S15)", () => {
    run("packages/server", ["tsx", "--test", ...SERVER]);
    run("packages/core", ["vitest", "run", ...CORE]);
    run("packages/web", ["vitest", "run", ...WEB]);
  });
  it("test:factory lists this file", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    assert.ok(
      pkg.scripts["test:factory"].includes("scripts/checks/kept1289.test.mjs"),
    );
  });
});
