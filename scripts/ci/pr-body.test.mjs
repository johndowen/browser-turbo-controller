import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ATTRIBUTION,
  buildPrBody,
  doorOf,
  prBodyProblems,
} from "./pr-body.mjs";

const good = `## Summary

- Adds a thing

## Evidence

Before: nothing. After: a thing.

## Merge Danger

- **Door:** two-way
- **Blast Radius:** one screen
`;

describe("pull request body check", () => {
  it("passes a body in the template shape", () => {
    assert.deepEqual(prBodyProblems(good), []);
    assert.equal(doorOf(good), "two-way");
  });
  it("fails a body that is only a list of ticket lines", () => {
    assert.deepEqual(prBodyProblems("- #1 thing\n- #2 other"), [
      "Missing the Summary section.",
      "Missing the Evidence section.",
      "Missing the Merge Danger section.",
    ]);
  });
  it("fails a missing Summary", () => {
    assert.deepEqual(prBodyProblems(good.replace("## Summary", "## Notes")), [
      "Missing the Summary section.",
    ]);
  });
  it("fails a missing Evidence", () => {
    assert.deepEqual(prBodyProblems(good.replace("## Evidence", "## Proof")), [
      "Missing the Evidence section.",
    ]);
  });
  it("fails a missing Merge Danger", () => {
    const body = good.slice(0, good.indexOf("## Merge Danger"));
    assert.deepEqual(prBodyProblems(body), [
      "Missing the Merge Danger section.",
    ]);
  });
  it("fails a Door that is not exactly one-way or two-way", () => {
    for (const door of ["maybe", "two way", "one-way or two-way"]) {
      const body = good.replace("two-way", door);
      assert.match(prBodyProblems(body)[0], /Door must be exactly/);
      assert.equal(doorOf(body), null);
    }
  });
  it("fails a missing Door", () => {
    assert.deepEqual(prBodyProblems(good.replace(/.*Door.*\n/, "")), [
      "Merge Danger has no Door.",
    ]);
  });
  it("fails a missing Blast Radius", () => {
    assert.deepEqual(prBodyProblems(good.replace(/.*Blast.*\n/, "")), [
      "Merge Danger has no Blast Radius.",
    ]);
  });
  it("passes a body made by ship, with the attribution lines", () => {
    const body = buildPrBody({
      branch: "feature/x",
      commits: ["RALPH: one (#1)", "RALPH: two (#2)"],
      files: ["packages/web/src/a.ts"],
    });
    assert.deepEqual(prBodyProblems(body), []);
    assert.equal(doorOf(body), "two-way");
    assert.ok(body.includes(ATTRIBUTION));
    assert.ok(body.includes("RALPH: two (#2)"));
  });
  it("a body made by ship for a migration says one-way and why", () => {
    const body = buildPrBody({
      branch: "feature/x",
      commits: ["c"],
      files: ["api/migrations/001.sql"],
    });
    assert.deepEqual(prBodyProblems(body), []);
    assert.equal(doorOf(body), "one-way");
    assert.match(body, /migrates or deletes data/);
  });
});
