import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { keptWrapperProblems } from "./keptWrappers.mjs";
import { testFactoryFiles, testFactoryPatterns } from "./testFactoryFiles.mjs";

const tracked = () =>
  execFileSync("git", ["ls-files"], { encoding: "utf8" }).split("\n");

describe("1376-S1 no kept wrapper test files", () => {
  it("1376-S1 the check returns one problem naming each fixture file", () => {
    const files = [
      "scripts/checks/kept9999.test.mjs",
      "scripts/checks/fooKept1239.test.mjs",
      "scripts/checks/fine.test.mjs",
    ];
    const problems = keptWrapperProblems(files);
    assert.equal(problems.length, 2);
    assert.ok(problems[0].includes(files[0]));
    assert.ok(problems[1].includes(files[1]));
  });
  it("1376-S1 no tracked file in scripts/checks is a kept wrapper", () => {
    const found = tracked().filter(
      (f) => f.startsWith("scripts/checks/") && /kept\d*\.test\.mjs$/i.test(f),
    );
    assert.deepEqual(found, []);
  });
  it("1376-S1 the guardrail ledger records the check as mechanical", () => {
    const g = JSON.parse(
      readFileSync("scripts/checks/guardrails.json", "utf8"),
    );
    const e = g.find((x) => x.check === "no-kept-wrappers");
    assert.equal(e?.kind, "mechanical");
  });
});

describe("1376-S2 test:factory names files by glob", () => {
  it("1376-S2 no pattern is a literal test-file path", () => {
    const literal = testFactoryPatterns().filter((p) => !p.includes("*"));
    assert.deepEqual(literal, []);
  });
  it("1376-S2 the expansion holds every check test and no packages, api or cloud file", () => {
    const files = testFactoryFiles();
    const onDisk = tracked().filter((f) =>
      /^scripts\/checks\/[^/]*\.test\.mjs$/.test(f),
    );
    for (const f of onDisk) assert.ok(files.includes(f), f);
    for (const f of [
      "scripts/ci/auditExceptions.test.mjs",
      "scripts/coach-clips/generate.test.mjs",
      "scripts/shots/shard.test.mjs",
      "scripts/apple-music-token.test.mjs",
      "scripts/apple-music-match.test.mjs",
    ])
      assert.ok(files.includes(f), f);
    assert.deepEqual(
      files.filter((f) => /^(packages|api|cloud)\//.test(f)),
      [],
    );
  });
  it("1376-S2 the five rule check files are in the expansion", () => {
    const files = testFactoryFiles();
    for (const n of [
      "dataLayer",
      "reloadRule",
      "riderSettingsRule",
      "storageRules",
      "e2eOpenWorkouts1231",
    ])
      assert.ok(files.includes(`scripts/checks/${n}.test.mjs`), n);
  });
});
