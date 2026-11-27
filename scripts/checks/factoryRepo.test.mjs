import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { boundaryProblems } from "../../factory/scripts/checks/boundaryRules.mjs";
import { factoryManifestProblems } from "../../factory/scripts/checks/factoryManifest.mjs";
import { REHEARSAL_RUNNING_ENV } from "../../factory/scripts/checks/rehearsalCheck.mjs";
import { rehearse } from "../../factory/scripts/factory/rehearse.mjs";

describe("this repository's factory manifest, boundary and rehearsal", () => {
  it("passes for the real repository", () => {
    assert.deepEqual(factoryManifestProblems(), []);
  });

  it("shows the real README carries the table", () => {
    assert.match(
      readFileSync("scripts/factory/README.md", "utf8"),
      /#### split \(\d+\)/,
    );
  });

  it("passes on the repository as it is", () => {
    const real = JSON.parse(
      readFileSync(
        new URL("../factory/manifest.json", import.meta.url),
        "utf8",
      ),
    ).files;
    const root = new URL("../../", import.meta.url);
    assert.deepEqual(
      boundaryProblems(real, (p) => readFileSync(new URL(p, root), "utf8"), [
        "@app/core",
      ]),
      [],
    );
  });

  it("exits successfully and builds the tree with no file from outside the factory boundary", () => {
    if (process.env[REHEARSAL_RUNNING_ENV]) return;
    const lines = [];
    const result = rehearse({ out: (l) => lines.push(l) });
    assert.equal(result.ok, true, result.error);
    assert.ok(lines.some((l) => /^built \d+ files/.test(l)));
  });
});
