import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

describe("this project's dead-code configuration", () => {
  it("runs knip with the repository configuration", () => {
    const config = JSON.parse(readFileSync("knip.json", "utf8"));
    assert.equal(config.ignoreExportsUsedInFile, false);
    for (const dir of ["api", "e2e", "scripts"]) {
      assert.ok(config.workspaces["."].entry.some((e) => e.startsWith(dir)));
    }
    assert.ok(!config.workspaces["."].entry.some((e) => e.startsWith("live")));
  });

  it("names its own ignored folders in factory.settings.json, not in the factory", () => {
    const settings = JSON.parse(readFileSync("factory.settings.json", "utf8"));
    assert.ok(settings.ignoredDirs.includes(".vercel"));
  });
});
