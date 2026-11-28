import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  precommitCommands,
  readProjectConfig,
} from "../../node_modules/@johndowen/software-factory/factory/scripts/config/projectConfig.mjs";
import { shippedFixtureFile } from "../../node_modules/@johndowen/software-factory/factory/scripts/factory/tree-test.mjs";
import { stepsFor } from "../../node_modules/@johndowen/software-factory/factory/scripts/factory/verify-export.mjs";

const config = readProjectConfig("factory.settings.json");

describe("this app's own config reproduces today's behaviour", () => {
  it("keeps the same verify commands", () => {
    const steps = stepsFor(config);
    for (const c of [
      "pnpm install --frozen-lockfile >",
      "pnpm check >",
      "pnpm ci:all --skip secrets >",
    ])
      assert.ok(steps.includes(c), c);
    assert.doesNotMatch(steps, /\bnpm /);
    assert.equal(config.packageManager, "pnpm");
  });
  it("keeps the same pre-commit commands", () => {
    assert.deepEqual(precommitCommands(config, { factory: true, app: true }), [
      "pnpm typecheck",
      "pnpm lint",
      "pnpm dead-code",
      "pnpm test:factory",
      "pnpm check:repo",
      "pnpm test:coverage",
    ]);
  });
  it("keeps the same gate, labels, filter, limit, image and standards", () => {
    assert.deepEqual(config.gates, ["red-before-green"]);
    assert.equal(config.labels.agent, "ready-for-agent");
    assert.equal(config.labels.human, "ready-for-human");
    assert.equal(config.filter, "assignee:@me -label:security");
    assert.equal(config.humanLimit, 8);
    assert.equal(
      config.image,
      `sandcastle:${JSON.parse(readFileSync("package.json", "utf8")).name}`,
    );
    assert.deepEqual(config.standards, [
      ".sandcastle/CODING_STANDARDS.md",
      ".sandcastle/UX_STANDARD.md",
    ]);
  });
});

describe("the fixture project config differs from this app's and is found through shippedFixtureFile", () => {
  it("reads the fixture config shipped with the tree", () => {
    const path = shippedFixtureFile("factory.settings.json");
    assert.equal(readProjectConfig(path).packageManager, "npm");
  });
});
