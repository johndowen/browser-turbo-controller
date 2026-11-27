import standaloneAssert from "node:assert/strict";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it, it as standaloneIt } from "node:test";
import {
  boundaryFiles,
  footprintProblems,
  repoFootprint,
} from "../../factory/scripts/checks/footprint.mjs";
import { FIXTURE_PROJECT as STANDALONE_FIXTURE } from "../../factory/scripts/factory/tree-test.mjs";

describe("the factory boundary of this repository", () => {
  const real = JSON.parse(
    readFileSync("scripts/factory/manifest.json", "utf8"),
  ).files;
  const realSettings = JSON.parse(
    readFileSync("factory.settings.json", "utf8"),
  );
  const derived = repoFootprint({ manifest: real, settings: realSettings });

  it("derives a footprint from the repository, not from a list written in the guard", () => {
    for (const f of ["api", "e2e", "packages"]) {
      assert.ok(derived.folders.includes(f), f);
    }
    assert.ok(derived.packages.length >= 2);
    assert.ok(derived.vendors.length >= 1);
  });

  it("finds nothing under the factory boundary that names it", () => {
    assert.deepEqual(footprintProblems(boundaryFiles(real), derived), []);
  });

  it("fails when a factory file names the project", () => {
    const bad = [
      ...boundaryFiles(real),
      ["factory/leak.mjs", `read("${derived.folders[0]}/x")`],
    ];
    assert.equal(footprintProblems(bad, derived).length, 1);
  });
});

standaloneIt(
  "stands alone: the tree tests run against a shipped fixture project",
  () => {
    standaloneAssert.equal(STANDALONE_FIXTURE, "factory/fixture-project");
  },
);
