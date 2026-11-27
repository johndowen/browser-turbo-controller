import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { COMMAND_IDS, ciConfigProblem, readCiConfig } from "./config.mjs";
import { doorOfFiles } from "./door.mjs";
import { callerText, FACTORY_WORKFLOWS } from "./workflowText.mjs";

const FIXTURE =
  "factory/scripts/ci/fixtures/other-project/factory.settings.json";
const text = (name) => readFileSync(`.github/workflows/${name}`, "utf8");
const runLines = (yml) =>
  yml
    .split("\n")
    .filter((l) => /^\s*(- )?run:/.test(l))
    .join("\n");
const referencedCommands = (yml) => [
  ...new Set([...yml.matchAll(/\.commands\.(\w+) \}\}/g)].map((m) => m[1])),
];
const node = (args, env = {}) =>
  spawnSync("node", args, {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });

describe("the factory workflows are reusable and read the project config", () => {
  const own = readCiConfig();

  for (const name of FACTORY_WORKFLOWS) {
    it(`${name} is callable with project inputs and names a config path input`, () => {
      const yml = text(name);
      assert.match(yml, /\non:\n {2}workflow_call:\n/);
      assert.match(
        yml,
        /\n {6}config:\n[\s\S]*?default: factory\.settings\.json/,
      );
      assert.doesNotMatch(yml, /\n {2}(pull_request|push|schedule):/);
    });

    it(`${name} takes its commands from the config, not from text in the workflow`, () => {
      const yml = text(name);
      const runs = runLines(yml);
      for (const [id, command] of Object.entries(own.commands))
        assert.ok(
          !runs.includes(command),
          `${name} spells out ${id}: ${command}`,
        );
      assert.doesNotMatch(
        runs,
        /pnpm (typecheck|lint|dead-code|test|build|verify|shots|check)/,
      );
      assert.ok(
        !runs.includes("pnpm install"),
        `${name} spells out the install`,
      );
      for (const id of referencedCommands(yml))
        assert.ok(
          COMMAND_IDS.includes(id),
          `${name} reads unknown command ${id}`,
        );
    });
  }

  it("every command in the config is run by some factory workflow", () => {
    const used = new Set(
      FACTORY_WORKFLOWS.flatMap((n) => referencedCommands(text(n))),
    );
    for (const id of COMMAND_IDS)
      assert.ok(used.has(id), `no workflow runs ${id}`);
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
});

describe("this repository's runs behave as before", () => {
  it("the caller keeps the workflow name, the pull request and main triggers and the required All checks passed job that always runs", () => {
    const ci = callerText();
    assert.match(ci, /^name: CI and deploy$/m);
    assert.match(
      ci,
      /\non:\n {2}pull_request:\n {2}push:\n {4}branches: \[main\]/,
    );
    assert.match(
      ci,
      /\n {2}gate:\n {4}name: All checks passed\n {4}needs: checks\n {4}if: \$\{\{ always\(\) \}\}/,
    );
  });

  it("the gate passes when every job the scope asks for succeeded and fails when one did not, or when no results arrive", () => {
    const results = (over = {}) =>
      JSON.stringify(
        Object.fromEntries(
          Object.entries({
            scope: "success",
            typecheck: "success",
            lint: "success",
            "dead-code": "success",
            audit: "success",
            secrets: "success",
            ...over,
          }).map(([k, v]) => [k, { result: v }]),
        ),
      );
    const run = (needs) =>
      node(["factory/scripts/ci/scope.mjs", "gate", "false", "false"], {
        NEEDS: needs,
      });
    assert.equal(run(results()).status, 0);
    assert.equal(run(results({ lint: "failure" })).status, 1);
    assert.equal(run("{}").status, 1);
  });

  it("a two-way door still merges itself on green: ordinary changes and the new workflows are two-way, deploy.yml stays one-way", () => {
    for (const f of [
      ".github/workflows/ci.yml",
      ".github/workflows/factory-ci.yml",
      ".github/workflows/factory-pr-body.yml",
      "factory/scripts/ci/config.mjs",
      "factory.settings.json",
    ])
      assert.equal(doorOfFiles([f]).door, "two-way", f);
    assert.equal(doorOfFiles([".github/workflows/deploy.yml"]).door, "one-way");
  });

  it("the deploy still waits for the gate and the smoke check for the deploy", () => {
    const ci = callerText();
    assert.match(ci, /deploy:[\s\S]*?needs: \[checks, gate\]/);
    assert.match(ci, /smoke:[\s\S]*?needs: deploy/);
  });
});

describe("the door rule", () => {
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

  it("is read by the pull request body workflow through pr-body.mjs, which imports door.mjs", () => {
    assert.match(
      text("factory-pr-body.yml"),
      /node factory\/scripts\/ci\/pr-body\.mjs --check/,
    );
    assert.match(
      readFileSync("factory/scripts/ci/pr-body.mjs", "utf8"),
      /from "\.\/door\.mjs"/,
    );
  });
});

describe("a fixture project with different commands", () => {
  const fixture = readCiConfig(FIXTURE);

  it("has a valid config with other commands, install, node and shards", () => {
    assert.equal(ciConfigProblem(readFileSync(FIXTURE, "utf8")), null);
    assert.notEqual(
      fixture.commands.typecheck,
      readCiConfig().commands.typecheck,
    );
    assert.equal(fixture.install, "npm ci");
  });

  it("gives the same reusable workflows everything they read, from its config alone", () => {
    for (const name of FACTORY_WORKFLOWS)
      for (const id of referencedCommands(text(name)))
        assert.ok(fixture.commands[id], `${name} needs ${id}`);
    const out = node(["factory/scripts/ci/config.mjs", "outputs", FIXTURE]);
    assert.equal(out.status, 0);
    assert.match(out.stdout, /shards=\[1,2\]/);
    assert.match(out.stdout, /nodeVersion=20/);
    assert.match(out.stdout, /liveSiteUrl=https:\/\/fixture\.example\.test/);
    assert.match(out.stdout, /npx tsc --noEmit/);
    const env = node(["factory/scripts/ci/config.mjs", "build-env", FIXTURE]);
    assert.equal(env.stdout.trim(), "API_URL=https://api.fixture.example.test");
  });

  it("stops with one line naming the field when the config is missing a command", () => {
    const dir = mkdtempSync(join(tmpdir(), "cfg-"));
    const bad = JSON.parse(readFileSync(FIXTURE, "utf8"));
    delete bad.ci.commands.lint;
    writeFileSync(join(dir, "s.json"), JSON.stringify(bad));
    const r = node([
      "factory/scripts/ci/config.mjs",
      "outputs",
      join(dir, "s.json"),
    ]);
    assert.equal(r.status, 1);
    assert.match(r.stderr.trim(), /ci\.commands\.lint/);
    assert.equal(r.stderr.trim().split("\n").length, 1);
  });
});
