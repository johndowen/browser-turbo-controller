import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { factoryChecks } from "../../node_modules/@johndowen/software-factory/factory/scripts/checks/factoryLayer.mjs";
import {
  createContext,
  runChecks,
} from "../../node_modules/@johndowen/software-factory/factory/scripts/checks/runner.mjs";
import { ledgerCheckNames, projectChecks } from "./projectLayer.mjs";

const settings = JSON.parse(readFileSync("factory.settings.json", "utf8"));

describe("this app's project layer", () => {
  it("lists the layer in the project config and runs with the factory layer, reporting no failures", () => {
    assert.equal(settings.projectChecks, "scripts/checks/projectLayer.mjs");
    const ctx = createContext([], settings);
    ctx.projectCheckNames = ledgerCheckNames;
    const result = runChecks({
      factoryChecks,
      projectChecks,
      config: settings,
      ctx,
    });
    assert.deepEqual(result.problems, []);
    for (const c of [...factoryChecks, ...projectChecks]) {
      assert.ok(result.ran.includes(c.name), `${c.name} did not run`);
    }
  });

  it("keeps the app's own checks, glossary, baselines and ledger names out of the factory layer", () => {
    const names = projectChecks.map((c) => c.name);
    for (const n of [
      "glossary-terms",
      "spacing-tokens",
      "core-boundaries",
      "unsafe-typing",
      "storage-inventory",
    ]) {
      assert.ok(names.includes(n), n);
      assert.equal(
        factoryChecks.some((c) => c.name === n),
        false,
        n,
      );
    }
  });

  it("takes the door vendors, ignored folders and audit exceptions from the config", () => {
    assert.ok(settings.door.oneWay.length >= 3);
    assert.deepEqual(settings.ignoredDirs, [".vercel"]);
    assert.equal(settings.audit.exceptions, "scripts/ci/audit-exceptions.json");
  });
});
