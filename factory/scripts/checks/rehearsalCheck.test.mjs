import standaloneAssert from "node:assert/strict";
import assert from "node:assert/strict";
import { describe, it, it as standaloneIt } from "node:test";
import { FIXTURE_PROJECT as STANDALONE_FIXTURE } from "../factory/tree-test.mjs";
import {
  changedSince,
  REHEARSAL_BASE_ENV,
  REHEARSAL_RUNNING_ENV,
  rehearsalProblems,
  touchesFactoryFile,
} from "./rehearsalCheck.mjs";

const manifest = {
  files: {
    "factory/a.mjs": { class: "factory" },
    "app/b.mjs": { class: "project" },
    "app/c.mjs": { class: "split" },
  },
};
const never = () => assert.fail("the rehearsal must not run");

describe("the rehearsal runs when a factory file changes", () => {
  it("runs for a change to a file the manifest classes as factory", () => {
    assert.equal(touchesFactoryFile(["factory/a.mjs", "x.ts"], manifest), true);
  });
  it("runs when the change cannot be listed", () => {
    assert.equal(touchesFactoryFile(null, manifest), true);
    assert.equal(changedSince(""), null);
    assert.equal(
      changedSince("abc", () => {
        throw new Error("no such commit");
      }),
      null,
    );
  });
  it("does not run, and costs nothing, on a change that touches no factory file", () => {
    const problems = rehearsalProblems({
      env: { [REHEARSAL_BASE_ENV]: "abc" },
      manifest,
      changed: () => ["app/b.mjs", "app/c.mjs", "src/x.ts"],
      rehearse: never,
    });
    assert.deepEqual(problems, []);
    assert.equal(touchesFactoryFile([], manifest), false);
  });
  it("does not run when no base is given or when it is already running", () => {
    for (const env of [
      {},
      { [REHEARSAL_BASE_ENV]: "a", [REHEARSAL_RUNNING_ENV]: "1" },
    ])
      assert.deepEqual(
        rehearsalProblems({
          env,
          manifest,
          changed: () => ["factory/a.mjs"],
          rehearse: never,
        }),
        [],
      );
  });
  it("fails with the rehearsal's own message when it fails on a factory change", () => {
    const problems = rehearsalProblems({
      env: { [REHEARSAL_BASE_ENV]: "abc" },
      manifest,
      changed: () => ["factory/a.mjs"],
      rehearse: () => ({
        ok: false,
        error: 'factory/a.mjs: depends on "../x.mjs", which is outside\n',
      }),
    });
    assert.equal(problems.length, 1);
    assert.match(problems[0], /factory\/a\.mjs: depends on/);
  });
});

standaloneIt(
  "stands alone: the tree tests run against a shipped fixture project",
  () => {
    standaloneAssert.equal(STANDALONE_FIXTURE, "factory/fixture-project");
  },
);
