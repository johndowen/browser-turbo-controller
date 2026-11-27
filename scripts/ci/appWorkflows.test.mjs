import standaloneAssert from "node:assert/strict";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it, it as standaloneIt } from "node:test";
import { renderProjectPrompt } from "../../factory/.sandcastle/promptSlots.ts";
import { precommitCommands } from "../../factory/scripts/ci/precommit.mjs";
import {
  callerText,
  FACTORY_WORKFLOWS,
} from "../../factory/scripts/ci/workflowText.mjs";
import { readProjectConfig } from "../../factory/scripts/config/projectConfig.mjs";
import { FIXTURE_PROJECT as STANDALONE_FIXTURE } from "../../factory/scripts/factory/tree-test.mjs";
import { stepsFor } from "../../factory/scripts/factory/verify-export.mjs";

const text = (name) => readFileSync(`.github/workflows/${name}`, "utf8");

describe("this project's pipeline and workflows", () => {
  it("the merger does not rerun the full serial CI, the verify script does", () => {
    const merge = renderProjectPrompt("merge");
    assert.ok(merge.includes("Never run `pnpm ci:all`"));
    assert.ok(!/run `pnpm ci:all` once/.test(merge));
    assert.ok(
      readFileSync("factory.settings.json", "utf8").includes("pnpm ci:all"),
    );
    assert.ok(stepsFor(readProjectConfig()).includes("pnpm ci:all"));
  });

  it("is defined once, in door.mjs, and no workflow holds a copy", () => {
    assert.match(
      readFileSync("factory/scripts/ci/door.mjs", "utf8"),
      /const ONE_WAY_RULES/,
    );
    const all = [
      "ci.yml",
      "deploy.yml",
      "pr-body.yml",
      "gardener.yml",
      ...FACTORY_WORKFLOWS,
    ]
      .map(text)
      .join("\n");
    assert.doesNotMatch(all, /ONE_WAY_RULES|migrations\?|one-way/);
  });

  it("this repository calls each factory workflow by local path with its config", () => {
    const callers = [
      callerText(),
      text("pr-body.yml"),
      text("gardener.yml"),
    ].join("\n");
    for (const name of FACTORY_WORKFLOWS)
      assert.ok(
        callers.includes(`uses: ./.github/workflows/${name}`),
        `no caller of ${name}`,
      );
    assert.equal(
      (callers.match(/config: factory\.settings\.json/g) ?? []).length,
      5,
    );
    assert.match(text("deploy.yml"), /workflow_call:[\s\S]*config:/);
    assert.match(text("deploy.yml"), /ci\)\.install/);
  });

  it("runs only the half a change touches", () => {
    const f = precommitCommands(["factory/.sandcastle/loop.ts"]);
    assert.ok(f.includes("pnpm test:factory"));
    assert.ok(!f.includes("pnpm test:coverage"));
    const a = precommitCommands(["src/ui/a.ts"]);
    assert.ok(a.includes("pnpm test:coverage"));
    assert.ok(!a.includes("pnpm test:factory"));
    assert.ok(
      precommitCommands(["pnpm-lock.yaml"]).includes("pnpm test:factory"),
    );
  });
});

standaloneIt(
  "stands alone: the tree tests run against a shipped fixture project",
  () => {
    standaloneAssert.equal(STANDALONE_FIXTURE, "factory/fixture-project");
  },
);
