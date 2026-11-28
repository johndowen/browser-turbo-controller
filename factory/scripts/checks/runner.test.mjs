import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { factoryChecks } from "./factoryLayer.mjs";
import {
  createContext,
  disabledProblems,
  NON_SWITCHABLE,
  runChecks,
} from "./runner.mjs";

const settings = {
  securityOwner: "example-owner",
  projectHooks: ".sandcastle/project/hooks.ts",
};

describe("check runner layers", () => {
  it("reports a failure the project layer finds, as it does today", () => {
    const failing = [{ name: "sample-check", run: () => ["bad term"] }];
    const result = runChecks({
      factoryChecks: [],
      projectChecks: failing,
      config: settings,
    });
    assert.deepEqual(result.problems, ["bad term"]);
  });

  it("runs a check added to the project layer", () => {
    const added = { name: "my-own", run: () => ["project problem"] };
    const result = runChecks({
      factoryChecks: [],
      projectChecks: [added],
      config: settings,
    });
    assert.deepEqual(result.ran, ["my-own"]);
    assert.deepEqual(result.problems, ["project problem"]);
  });

  it("does not let a project check replace a factory check", () => {
    const factory = [{ name: "comments", run: () => ["real"] }];
    const project = [{ name: "comments", run: () => [] }];
    const result = runChecks({
      factoryChecks: factory,
      projectChecks: project,
      config: settings,
    });
    assert.equal(result.problems.includes("real"), true);
    assert.match(result.problems.join("\n"), /never edits the factory layer/);
    assert.deepEqual(result.ran, ["comments"]);
  });

  it("switches a factory check off only with a reason in the config", () => {
    const factory = [{ name: "comments", run: () => ["found"] }];
    const without = runChecks({
      factoryChecks: factory,
      config: { disabledChecks: { comments: " " } },
    });
    assert.match(without.problems.join("\n"), /without a reason/);
    assert.equal(without.problems.includes("found"), true);

    const withReason = runChecks({
      factoryChecks: factory,
      config: { disabledChecks: { comments: "generated files" } },
    });
    assert.deepEqual(withReason.problems, []);
    assert.deepEqual(withReason.ran, []);
  });

  it("cannot switch off the five rules no project can switch off", () => {
    assert.equal(NON_SWITCHABLE.length, 5);
    for (const name of NON_SWITCHABLE) {
      const factory = [{ name, run: () => ["held"] }];
      const result = runChecks({
        factoryChecks: factory,
        config: { disabledChecks: { [name]: "we want to" } },
      });
      assert.equal(result.problems.includes("held"), true, name);
      assert.equal(
        disabledProblems({ disabledChecks: { [name]: "x" } }).length,
        1,
      );
    }
  });

  it("runs the factory layer against a fixture project with none of the project layer's checks", () => {
    const dir = mkdtempSync(join(tmpdir(), "fixture-"));
    const files = {
      "package.json": JSON.stringify({ scripts: { check: "true" } }),
      "CLAUDE.md": "# fixture\n",
      "README.md": "# fixture\n",
      ".gitleaks.toml": "",
      "factory.settings.json": JSON.stringify({ securityOwner: "someone" }),
      "scripts/checks/guardrails.json": JSON.stringify({ rules: [] }),
    };
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    const here = process.cwd();
    process.chdir(dir);
    try {
      const ran = runChecks({
        factoryChecks: factoryChecks.filter(
          (c) =>
            !["factory-manifest", "guardrail-ledger", "secret-rules"].includes(
              c.name,
            ),
        ),
        config: { securityOwner: "someone" },
        ctx: createContext(),
      });
      assert.deepEqual(ran.problems, []);
      assert.ok(ran.ran.includes("comments"));
      assert.equal(ran.ran.includes("sample-check"), false);
    } finally {
      process.chdir(here);
    }
  });

  it("skips the folders the project config names, and no others of its own", () => {
    const dir = mkdtempSync(join(tmpdir(), "ignored-"));
    for (const path of ["keep/a.txt", "hosted/b.txt", "node_modules/c.txt"]) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), "x");
    }
    const here = process.cwd();
    process.chdir(dir);
    try {
      assert.deepEqual(createContext([], { ignoredDirs: ["hosted"] }).list(), [
        "keep/a.txt",
      ]);
      assert.deepEqual(createContext([]).list(), [
        "hosted/b.txt",
        "keep/a.txt",
      ]);
    } finally {
      process.chdir(here);
    }
  });

  it("lists a folder that does not exist as no files", () => {
    const dir = mkdtempSync(join(tmpdir(), "missing-"));
    const here = process.cwd();
    process.chdir(dir);
    try {
      assert.deepEqual(createContext([]).list("factory"), []);
    } finally {
      process.chdir(here);
    }
  });

  it("runs the factory-manifest check only where the factory's own source is", () => {
    const dir = mkdtempSync(join(tmpdir(), "no-factory-"));
    for (const path of [
      "scripts/factory/manifest.json",
      "scripts/factory/README.md",
    ]) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), "{}");
    }
    const here = process.cwd();
    process.chdir(dir);
    try {
      const check = factoryChecks.find((c) => c.name === "factory-manifest");
      assert.deepEqual(check.run(createContext([])), []);
    } finally {
      process.chdir(here);
    }
  });
});
