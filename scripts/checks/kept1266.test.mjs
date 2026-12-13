import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

const FILES = [
  "auth.test.ts",
  "authContract1172.test.ts",
  "clerkAuth.test.ts",
  "clerkContract.test.ts",
  "ridesBackup.test.ts",
  "ridesDelete.test.ts",
  "ridesImport.test.ts",
  "ridesIntervals.test.ts",
  "ridesModuleSync.test.ts",
  "ridesRecord.test.ts",
  "syncReliability.test.ts",
  "syncRunner1130.test.ts",
  "answersFresh1184.test.tsx",
  "auth1180.test.tsx",
  "calendarUploaded1191.test.tsx",
  "importFitNoWait.test.tsx",
  "ridesDeleteKept1123.test.tsx",
  "ridesOutbox1098.test.tsx",
  "ridesOutboxKept1098.test.tsx",
  "settingsIdentity.test.tsx",
  "settingsSignIn1157.test.tsx",
  "workoutsAccount1196.test.tsx",
].map((f) => `packages/web/src/${f}`);

describe("1266 kept and wiring", () => {
  it("1266-S10 test:factory lists this file", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    assert.ok(
      pkg.scripts["test:factory"].includes("scripts/checks/kept1266.test.mjs"),
    );
  });
  it("1266-S11 the existing auth tests pass under vitest", () => {
    const r = spawnSync("pnpm", ["exec", "vitest", "run", ...FILES], {
      encoding: "utf8",
      timeout: WORLD_TEST_TIMEOUT_MS,
    });
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  });
});
