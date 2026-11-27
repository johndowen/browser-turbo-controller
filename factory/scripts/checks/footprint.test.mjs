import standaloneAssert from "node:assert/strict";
import assert from "node:assert/strict";
import { describe, it, it as standaloneIt } from "node:test";
import { FIXTURE_PROJECT as STANDALONE_FIXTURE } from "../factory/tree-test.mjs";
import {
  appFootprint,
  footprintPattern,
  footprintProblems,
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

standaloneIt(
  "stands alone: the tree tests run against a shipped fixture project",
  () => {
    standaloneAssert.equal(STANDALONE_FIXTURE, "factory/fixture-project");
  },
);
