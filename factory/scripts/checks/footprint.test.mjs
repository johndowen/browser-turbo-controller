import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  appFootprint,
  boundaryFiles,
  footprintPattern,
  footprintProblems,
  repoFootprint,
} from "./footprint.mjs";

const manifest = {
  "factory/run.mjs": { class: "factory" },
  "factory/scripts/a.mjs": { class: "factory" },
  "lefthook.yml": { class: "factory" },
};
const tracked = [
  "factory/run.mjs",
  "factory/scripts/a.mjs",
  "scripts/mine.mjs",
  "services/billing/index.ts",
  "widgets/a/package.json",
  "notes/readme.md",
  ".github/ci.yml",
  "package.json",
];
const settings = { vendors: ["AcmeHost"] };
const footprint = appFootprint({
  tracked,
  manifest,
  packageJsons: ['{"name":"@shop/widgets"}', '{"name":"billing-svc"}'],
  settings,
});

describe("app footprint", () => {
  it("derives top-level folders, workspace package names and configured vendors from the repository", () => {
    assert.deepEqual(footprint.folders.sort(), [
      "notes",
      "services",
      "widgets",
    ]);
    assert.deepEqual(footprint.packages, ["@shop/widgets", "billing-svc"]);
    assert.deepEqual(footprint.vendors, ["AcmeHost"]);
  });

  it("leaves out folders the factory also holds, and dot folders", () => {
    assert.equal(footprint.folders.includes("scripts"), false);
    assert.equal(footprint.folders.includes(".github"), false);
  });

  it("fails a factory file that names a folder, a package or a vendor", () => {
    for (const text of [
      'read("services/billing.ts")',
      'import x from "@shop/widgets/a"',
      "see billing-svc",
      "deploy to acmehost",
    ]) {
      const found = footprintProblems([["factory/x.mjs", text]], footprint);
      assert.equal(found.length, 1, text);
      assert.match(found[0], /factory\/x\.mjs/);
    }
  });

  it("passes a file that names none, and words that only contain a folder name", () => {
    assert.deepEqual(
      footprintProblems(
        [["factory/x.mjs", "my-notes/ and renotes/ and factory/scripts/a"]],
        footprint,
      ),
      [],
    );
    assert.equal(
      footprintPattern({ folders: [], packages: [], vendors: [] }),
      null,
    );
  });
});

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
