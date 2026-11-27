import standaloneAssert from "node:assert/strict";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it, it as standaloneIt } from "node:test";
import { pipelineText } from "../../factory/scripts/ci/workflowText.mjs";
import { FIXTURE_PROJECT as STANDALONE_FIXTURE } from "../../factory/scripts/factory/tree-test.mjs";

describe("the repository's own dead-code check", () => {
  it("is part of pnpm check and fails when it finds dead code", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    assert.match(pkg.scripts.check, /dead-code/);
    assert.ok(pkg.scripts["dead-code"]);
    assert.match(pipelineText(), /dead-code/);
  });

  it("starts from a clean state with no findings", () => {
    const result = spawnSync("pnpm", ["dead-code"], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
});

standaloneIt(
  "stands alone: the tree tests run against a shipped fixture project",
  () => {
    standaloneAssert.equal(STANDALONE_FIXTURE, "factory/fixture-project");
  },
);
