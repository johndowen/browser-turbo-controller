import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const BOUNDARY = "factory/";
const FIXED_LOCATION = new Set([
  ".github/triage/PROMPT.md",
  ".github/workflows/ci.yml",
  ".github/workflows/factory-ci.yml",
  ".github/workflows/factory-gardener.yml",
  ".github/workflows/factory-smoke.yml",
  ".github/workflows/factory-pr-body.yml",
  ".github/workflows/gardener.yml",
  ".github/workflows/pr-body.yml",
  ".github/workflows/triage-idea.yml",
  ".gitleaksignore",
  ".sandcastle/main.ts",
  "lefthook.yml",
  "patches/@ai-hero__sandcastle@0.14.0.patch",
]);

const manifest = JSON.parse(
  readFileSync(
    new URL("../../../scripts/factory/manifest.json", import.meta.url),
    "utf8",
  ),
).files;

describe("factory boundary", () => {
  it("every file classed factory is under factory/, except files a tool needs at a fixed path", () => {
    const outside = Object.entries(manifest)
      .filter(([, e]) => e.class === "factory")
      .map(([path]) => path)
      .filter((p) => !p.startsWith(BOUNDARY) && !FIXED_LOCATION.has(p));
    assert.deepEqual(outside, []);
  });
  it("the fixed-path exceptions are real factory files", () => {
    for (const p of FIXED_LOCATION) {
      assert.equal(manifest[p]?.class, "factory", p);
    }
  });
  it("no old location of a moved file remains", () => {
    for (const p of [
      ".sandcastle/loop.ts",
      "scripts/factory/factory.mjs",
      "scripts/factory/lib.mjs",
      "scripts/ci/door.mjs",
      "scripts/gardener/plan.mjs",
    ]) {
      assert.equal(p in manifest, false, p);
    }
  });
});
