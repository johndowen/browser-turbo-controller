import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { repoFootprint } from "../../node_modules/@johndowen/software-factory/factory/scripts/checks/footprint.mjs";
import { doorOfFiles } from "../../node_modules/@johndowen/software-factory/factory/scripts/ci/door.mjs";

describe("this project's door rules, read from factory.settings.json", () => {
  it("decides the hosting and sign-in files one-way, as before the rules moved", () => {
    for (const f of ["vercel.json", ".vercel/project.json", "api/clerk.ts"]) {
      assert.equal(doorOfFiles([f]).door, "one-way", f);
    }
    assert.equal(
      doorOfFiles(["vercel.json"]).reasons[0].why,
      "changes deployment settings",
    );
    assert.equal(
      doorOfFiles(["api/clerk.ts"]).reasons[0].why,
      "changes the sign-in provider's configuration",
    );
  });
  it("keeps ordinary files two-way", () => {
    assert.equal(doorOfFiles(["packages/web/src/a.ts"]).door, "two-way");
  });
});

describe("the project layer holds what the factory does not know", () => {
  it("the footprint guard learns this project's vendors from factory.settings.json", () => {
    const settings = JSON.parse(readFileSync("factory.settings.json", "utf8"));
    const manifest = JSON.parse(
      readFileSync("scripts/factory/manifest.json", "utf8"),
    ).files;
    const { vendors } = repoFootprint({ manifest, settings });
    assert.ok(vendors.includes("Vercel"));
  });
});
