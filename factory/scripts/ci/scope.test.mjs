import standaloneAssert from "node:assert/strict";
import assert from "node:assert/strict";
import { describe, it, it as standaloneIt } from "node:test";
import { assertNeutralFile } from "../checks/neutralTest.mjs";
import { FIXTURE_PROJECT as STANDALONE_FIXTURE } from "../factory/tree-test.mjs";
import { doorOfFiles } from "./door.mjs";
import {
  APP_JOBS,
  expectedJobs,
  FACTORY_JOBS,
  gateProblems,
  scopeOfFiles,
} from "./scope.mjs";
import { pipelineText } from "./workflowText.mjs";

const ci = pipelineText();
const all = (scope, result) =>
  Object.fromEntries(
    [
      "typecheck",
      "test",
      "build",
      "lint",
      "dead-code",
      "browser",
      "browser-shard",
      "audit",
      "secrets",
    ].map((j) => [j, expectedJobs(scope).includes(j) ? result : "skipped"]),
  );

describe("scope of a change", () => {
  it("factory-only paths skip the browser shards and the deploy; app-only paths skip the factory tests", () => {
    const f = scopeOfFiles([
      "factory/.sandcastle/loop.ts",
      "factory/scripts/factory/ship.mjs",
    ]);
    assert.deepEqual(f, { factory: true, app: false });
    for (const j of APP_JOBS) assert.ok(!expectedJobs(f).includes(j));
    const a = scopeOfFiles(["src/ui/src/App.tsx"]);
    assert.deepEqual(a, { factory: false, app: true });
    for (const j of FACTORY_JOBS) assert.ok(!expectedJobs(a).includes(j));
  });

  it("a change touching both, or a shared file, or an unknown diff runs everything", () => {
    const both = { factory: true, app: true };
    assert.deepEqual(
      scopeOfFiles(["factory/.sandcastle/loop.ts", "src/ui/a.ts"]),
      both,
    );
    for (const f of [
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      ".github/workflows/ci.yml",
    ])
      assert.deepEqual(scopeOfFiles([f]), both);
    assert.deepEqual(scopeOfFiles(null), both);
  });

  it("the workflow gates jobs on the scope outputs and the deploy on the app", () => {
    assert.match(ci, /browser-shard:[\s\S]*?needs\.scope\.outputs\.app/);
    assert.match(ci, /repo-checks:[\s\S]*?needs\.scope\.outputs\.factory/);
    assert.match(ci, /deploy:[\s\S]*?needs\.scope\.outputs\.app == 'true'/);
  });
});

describe("All checks passed", () => {
  it("is the always-run gate and passes when every expected job succeeded", () => {
    assert.match(ci, /gate:[\s\S]*?if: \$\{\{ always\(\) \}\}/);
    const s = { factory: true, app: false };
    assert.deepEqual(gateProblems(s, all(s, "success")), []);
  });

  it("fails when a check that should have run was skipped or failed", () => {
    const s = { factory: false, app: true };
    const r = all(s, "success");
    r["browser-shard"] = "skipped";
    assert.match(gateProblems(s, r).join("\n"), /browser-shard.*skipped/);
    r["browser-shard"] = "failure";
    assert.equal(gateProblems(s, r).length, 1);
  });
});

describe("All checks passed when the scope job fails", () => {
  it("fails instead of treating the skipped jobs as untouched", () => {
    const s = { factory: false, app: false };
    const r = { ...all(s, "success"), scope: "failure" };
    assert.match(gateProblems(s, r).join("\n"), /scope.*failure/);
  });
});

describe("door rule", () => {
  it("is unchanged: deploy.yml is one-way, ci.yml and scope.mjs are two-way", () => {
    assert.equal(doorOfFiles([".github/workflows/deploy.yml"]).door, "one-way");
    assert.equal(
      doorOfFiles([".github/workflows/ci.yml", "factory/scripts/ci/scope.mjs"])
        .door,
      "two-way",
    );
  });
});

describe("factory knowledge of the app", () => {
  it("this test file names nothing that belongs to the project it runs in", () => {
    assertNeutralFile(import.meta.url);
  });
});

standaloneIt(
  "stands alone: the tree tests run against a shipped fixture project",
  () => {
    standaloneAssert.equal(STANDALONE_FIXTURE, "factory/fixture-project");
  },
);
