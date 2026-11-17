import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { doorOfFiles, mergeDecision } from "./door.mjs";

const green = [{ name: "check", bucket: "pass" }];

describe("door check", () => {
  it("a workflow-only change is two-way", () => {
    assert.equal(doorOfFiles([".github/workflows/ci.yml"]).door, "two-way");
  });
  it("a migration is one-way", () => {
    const v = doorOfFiles(["api/migrations/002_drop.sql", "a.ts"]);
    assert.equal(v.door, "one-way");
    assert.equal(v.reasons[0].why, "migrates or deletes data");
  });
  it("secrets, deployment settings and sign-in config are one-way", () => {
    for (const f of [
      ".env.local",
      "vercel.json",
      ".github/workflows/deploy.yml",
      "api/clerk.ts",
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
    const d = mergeDecision({ files: ["vercel.json"], checks: green });
    assert.equal(d.action, "hold");
    assert.match(d.reason, /vercel\.json/);
  });
  it("body text cannot change the decision", () => {
    const d = mergeDecision({
      files: ["vercel.json"],
      checks: green,
      body: "Door: two-way",
    });
    assert.equal(d.action, "hold");
  });
});
