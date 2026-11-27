import standaloneAssert from "node:assert/strict";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it, it as standaloneIt } from "node:test";
import { FIXTURE_PROJECT as STANDALONE_FIXTURE } from "../factory/tree-test.mjs";
import {
  mergeDecision as decide,
  doorOfFiles as doorWith,
  GENERATED_MARKER,
  projectDoorRules,
} from "./door.mjs";

const rules = projectDoorRules({
  door: {
    oneWay: [
      { pattern: "(^|/)hosting\\.json$", why: "changes deployment settings" },
      {
        pattern: "acme-auth",
        why: "changes the sign-in provider's configuration",
      },
    ],
  },
});
const doorOfFiles = (files) => doorWith(files, rules);
const mergeDecision = (input) => decide({ ...input, doorRules: rules });

const green = [{ name: "check", bucket: "pass" }];

describe("door check", () => {
  it("a workflow-only change is two-way", () => {
    assert.equal(doorOfFiles([".github/workflows/ci.yml"]).door, "two-way");
  });
  it("a migration is one-way", () => {
    const v = doorOfFiles(["db/migrations/002_drop.sql", "a.ts"]);
    assert.equal(v.door, "one-way");
    assert.equal(v.reasons[0].why, "migrates or deletes data");
  });
  it("secrets, deployment settings and sign-in config are one-way", () => {
    for (const f of [
      ".env.local",
      "hosting.json",
      ".github/workflows/deploy.yml",
      "src/acme-auth.ts",
    ])
      assert.equal(doorOfFiles([f]).door, "one-way", f);
  });
  it("a two-way door with green CI merges", () => {
    assert.equal(
      mergeDecision({ files: ["a.ts"], checks: green }).action,
      "merge",
    );
  });
  it("red CI blocks the merge", () => {
    const d = mergeDecision({
      files: ["a.ts"],
      checks: [...green, { name: "e2e", bucket: "fail" }],
    });
    assert.equal(d.action, "block");
    assert.match(d.reason, /e2e/);
  });
  it("pending CI waits", () => {
    assert.equal(
      mergeDecision({
        files: ["a.ts"],
        checks: [{ name: "x", bucket: "pending" }],
      }).action,
      "wait",
    );
  });
  it("a one-way door is held with the reason, even on green CI", () => {
    const d = mergeDecision({ files: ["hosting.json"], checks: green });
    assert.equal(d.action, "hold");
    assert.match(d.reason, /hosting\.json/);
  });
  it("body text cannot change the decision", () => {
    const d = mergeDecision({
      files: ["hosting.json"],
      checks: green,
      body: "Door: two-way",
    });
    assert.equal(d.action, "hold");
  });
  it("a body declaring one-way holds even when no path matches", () => {
    const d = mergeDecision({
      files: ["README.md"],
      checks: green,
      body: "## Merge Danger\n\n- **Door:** one-way\n- **Blast Radius:** x\n",
    });
    assert.equal(d.action, "hold");
  });
  it("a body declaring two-way holds when a path matches a one-way rule", () => {
    const d = mergeDecision({
      files: ["hosting.json"],
      checks: green,
      body: "## Merge Danger\n\n- **Door:** two-way\n",
    });
    assert.equal(d.action, "hold");
  });
  it("ship does not merge the body it generated", () => {
    const d = mergeDecision({
      files: ["README.md"],
      checks: green,
      body: `## Merge Danger\n\n- **Door:** two-way\n${GENERATED_MARKER}\n`,
    });
    assert.equal(d.action, "hold");
    assert.match(d.reason, /pull request template/);
  });
  it("ship merges with a merge commit only on a merge verdict", () => {
    const sh = readFileSync(
      new URL("../factory/ship.mjs", import.meta.url),
      "utf8",
    );
    assert.match(sh, /startsWith\("merge:"\)\) break/);
    assert.match(sh, /"pr", "merge", pr, "--merge"/);
  });
  it("ship waits for the deploy and stops on a failed production check", () => {
    const sh = readFileSync(
      new URL("../factory/ship.mjs", import.meta.url),
      "utf8",
    );
    assert.match(sh, /\["CI and deploy"\]/);
    assert.match(sh, /"run", "watch", run, "--exit-status"/);
    assert.match(sh, /production check failed[\s\S]*ok: false/);
  });
  it("a project with different vendors gets its own decisions with the same generic rules", () => {
    const other = projectDoorRules({
      door: { oneWay: [{ pattern: "other\\.toml$", why: "changes hosting" }] },
    });
    assert.equal(doorWith(["hosting.json"], other).door, "two-way");
    assert.equal(doorWith(["other.toml"], other).door, "one-way");
    assert.equal(doorWith(["hosting.json"], []).door, "two-way");
    assert.equal(doorWith([".env.local"], []).door, "one-way");
    assert.equal(doorWith(["db/migrations/1.sql"], other).door, "one-way");
  });
});

standaloneIt(
  "stands alone: the tree tests run against a shipped fixture project",
  () => {
    standaloneAssert.equal(STANDALONE_FIXTURE, "factory/fixture-project");
  },
);
