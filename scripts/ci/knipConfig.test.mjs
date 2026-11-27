import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { repoFootprint } from "../../factory/scripts/checks/footprint.mjs";

describe("this project's dead-code configuration", () => {
  it("runs knip with the repository configuration", () => {
    const config = JSON.parse(readFileSync("knip.json", "utf8"));
    assert.equal(config.ignoreExportsUsedInFile, false);
    for (const dir of ["api", "e2e", "scripts"]) {
      assert.ok(config.workspaces["."].entry.some((e) => e.startsWith(dir)));
    }
    assert.ok(!config.workspaces["."].entry.some((e) => e.startsWith("live")));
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
