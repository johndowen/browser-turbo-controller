import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { ownerLoginProblems } from "../../factory/scripts/checks/ownerLogin.mjs";
import { factoryFiles } from "../../factory/scripts/factory/rehearse.mjs";
import { readSecurityOwner } from "../../factory/scripts/factory/settings.mjs";

const settings = readFileSync("factory.settings.json", "utf8");
const manifest = JSON.parse(
  readFileSync("scripts/factory/manifest.json", "utf8"),
);

describe("this project's security owner", () => {
  it("is the committed value in factory.settings.json", () => {
    assert.equal(readSecurityOwner(settings), "johndowen");
  });

  it("is named by no file under the factory boundary, and the value is read from the config", () => {
    const owner = readSecurityOwner(settings);
    const files = factoryFiles(manifest).map((p) => [
      p,
      readFileSync(p, "utf8"),
    ]);
    assert.ok(files.length > 0);
    assert.deepEqual(ownerLoginProblems(owner, files), []);
  });

  it("states the config-only rule in the project instructions", () => {
    const text = readFileSync("CLAUDE.md", "utf8");
    assert.match(
      text,
      /security owner is a GitHub login set in the project config as `securityOwner`; the factory never hard-codes it, and a missing or invalid value is an error, never a fallback/,
    );
  });
});
