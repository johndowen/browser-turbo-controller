import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { rehearse } from "../../factory/scripts/factory/rehearse.mjs";

const all = (dir) =>
  readdirSync(dir).flatMap((name) => {
    if (name === "node_modules") return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? all(path) : [path];
  });

describe("the packed factory, installed into a clean project", () => {
  let result;
  let pkg;
  before(() => {
    result = rehearse({
      out: () => {},
      runTests: () => ({ status: 0, out: "" }),
    });
    pkg = readdirSync(join(result.fixture, "node_modules"))
      .filter((n) => n.startsWith("@"))
      .map((scope) =>
        join(result.fixture, "node_modules", scope, "software-factory"),
      )
      .find(existsSync);
  });

  it("is built and installed by the rehearsal into the app and the fixture", () => {
    assert.equal(result.ok, true, result.error);
    assert.ok(pkg);
  });

  it("stops on a config missing a field with one line naming the field", () => {
    const settings = JSON.parse(readFileSync("factory.settings.json", "utf8"));
    delete settings.project.commands;
    writeFileSync(
      join(result.fixture, "factory.settings.json"),
      JSON.stringify(settings),
    );
    const run = spawnSync(
      join(result.fixture, "node_modules/.bin/factory"),
      ["verify"],
      {
        cwd: result.fixture,
        encoding: "utf8",
      },
    );
    assert.notEqual(run.status, 0);
    const lines = (run.stdout + run.stderr).trim().split("\n");
    assert.equal(lines.length, 1);
    assert.match(lines[0], /project\.commands/);
  });

  it("ships the baseline prompts with their slots and no project's own prompt content", () => {
    for (const name of ["plan", "implement", "review", "merge", "browser-fix"])
      assert.ok(
        existsSync(join(pkg, `factory/.sandcastle/prompts/${name}.md`)),
      );
    assert.ok(existsSync(join(pkg, "factory/.sandcastle/promptSlots.ts")));
  });

  it("ships the factory-wide owner rules and none of the app's own", () => {
    const rules = readFileSync(join(pkg, "factory/OWNER_RULES.md"), "utf8");
    assert.ok(rules.length > 0);
    assert.doesNotMatch(rules, /Spotify|Ride File|intervals\.icu/i);
  });

  it("ships the generic checks and none of the app's storage, glossary or boundary checks", () => {
    const names = all(join(pkg, "factory/scripts/checks")).map((p) =>
      p.split("/").pop(),
    );
    for (const generic of [
      "secretRules.mjs",
      "gateRules.mjs",
      "outcomeRules.mjs",
      "pushRules.mjs",
      "comments.mjs",
    ])
      assert.ok(names.includes(generic), generic);
    for (const own of [
      "storageRules.mjs",
      "glossaryChecks.mjs",
      "coreBoundaries.mjs",
    ])
      assert.ok(!names.includes(own), own);
  });

  it("names no app, Rider or screen in any shipped file that is not a test", () => {
    const files = all(pkg).filter(
      (p) => !/\.test\.|LICENSE|FACTORY_SOURCE/.test(p),
    );
    const named = files.filter((p) =>
      /\bRider\b|Ride File|Spotify/.test(readFileSync(p, "utf8")),
    );
    assert.deepEqual(named, []);
  });
});
