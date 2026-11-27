import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { fixtureFile } from "../factory/tree-test.mjs";
import { stepsFor } from "../factory/verify-export.mjs";
import {
  parseProjectConfig,
  precommitCommands,
  projectConfigProblem,
  readProjectConfig,
  selectGates,
} from "./projectConfig.mjs";

const fixture = fileURLToPath(
  new URL("./fixtures/python-project/factory.settings.json", import.meta.url),
);
const own = fileURLToPath(
  new URL("../../../factory.settings.json", import.meta.url),
);
const factoryRoot = fileURLToPath(new URL("../../", import.meta.url));

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name === "fixtures") return [];
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe("a fixture project with another stack", () => {
  const config = readProjectConfig(fixture);
  it("runs verify with its own package manager commands", () => {
    const steps = stepsFor(config);
    assert.match(steps, /uv sync --frozen >/);
    assert.match(steps, /uv run pytest >/);
    assert.doesNotMatch(steps, /pnpm/);
  });
  it("picks its own pre-commit commands by scope", () => {
    assert.deepEqual(precommitCommands(config, { factory: false, app: true }), [
      "uv run ruff check .",
      "uv run pytest tests/app",
    ]);
  });
  it("runs a different set of gates from this app's", () => {
    const available = [{ name: "red-before-green" }];
    assert.deepEqual(selectGates(config, available), []);
    assert.equal(config.labels.agent, "agent-ready");
    assert.equal(config.humanLimit, 3);
  });
});

describe("a missing or invalid config", () => {
  const good = readFileSync(own, "utf8");
  const without = (mutate) => {
    const s = JSON.parse(good);
    mutate(s.project);
    return JSON.stringify(s);
  };
  const cases = [
    ["project.packageManager", (p) => delete p.packageManager],
    ["project.image", (p) => delete p.image],
    ["project.commands.install", (p) => delete p.commands.install],
    ["project.commands.precommit", (p) => delete p.commands.precommit],
    ["project.gates", (p) => delete p.gates],
    ["project.labels.human", (p) => delete p.labels.human],
    ["project.filter", (p) => delete p.filter],
    ["project.humanLimit", (p) => (p.humanLimit = 0)],
    ["project.standards", (p) => delete p.standards],
  ];
  for (const [field, mutate] of cases) {
    it(`names ${field} in one line`, () => {
      const problem = projectConfigProblem(without(mutate));
      assert.ok(problem?.includes(field), problem);
      assert.equal(problem.includes("\n"), false);
      assert.throws(
        () => parseProjectConfig(without(mutate)),
        new RegExp(field.replace(/\./g, "\\.")),
      );
    });
  }
  it("names the project section when it is missing", () => {
    assert.match(projectConfigProblem("{}"), /project section/);
  });
  it("rejects a gate the factory does not have", () => {
    assert.throws(
      () => selectGates({ gates: ["nope"] }, []),
      /project\.gates names "nope"/,
    );
  });
});

const appWords = new RegExp(
  [
    ["browser", "turbo"].join("-"),
    `\\b${["Ri", "der"].join("")}\\b`,
    "spotify",
    "apple music",
  ].join("|"),
  "i",
);

describe("the factory core", () => {
  it("carries its own manifest check and rehearsal check inside the package", () => {
    for (const f of ["factoryManifest.mjs", "rehearsalCheck.mjs"]) {
      assert.ok(
        files(factoryRoot).some((p) => p.endsWith(`checks/${f}`)),
        f,
      );
    }
  });

  it("names no app, user or view of this project", () => {
    const hits = files(factoryRoot)
      .filter((f) => /\.(mjs|ts|sh|md|yml|json|txt)$/.test(f))
      .filter((f) => !/\.test\.(mjs|ts)$/.test(f))
      .filter((f) => appWords.test(readFileSync(f, "utf8")));
    assert.deepEqual(hits, []);
  });
});

describe("the fixture project config is found through fixtureFile", () => {
  it("reads the fixture config shipped with the tree", () => {
    const path = fixtureFile("factory.settings.json");
    assert.match(path, /fixture-project/);
    assert.equal(readProjectConfig(path).packageManager, "npm");
  });
});
