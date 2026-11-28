import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { pipelineText } from "../../node_modules/@johndowen/software-factory/factory/scripts/ci/workflowText.mjs";

const ci = pipelineText();

describe("this project's live sign-in check is gone", () => {
  it("A test shows the pipeline no longer calls any live Clerk check, and no workflow, script, test or document for the live Clerk check remains (the live spec, its workflow, its harness and their tests are removed)", () => {
    assert.doesNotMatch(ci, /live-check/);
    for (const f of [
      ".github/workflows/live-check.yml",
      "live/clerk.spec.ts",
      "scripts/ci/live-check.mjs",
      "scripts/ci/live-check.test.mjs",
    ])
      assert.throws(() => readFileSync(f), f);
    assert.doesNotMatch(
      readFileSync("README.md", "utf8"),
      /live-check|live Clerk check/,
    );
    assert.doesNotMatch(readFileSync("CLAUDE.md", "utf8"), /live check runs/);
  });

  it("The README says in one place how to refresh the recorded responses by hand from Clerk, and what runs after a deploy", () => {
    const readme = readFileSync("README.md", "utf8");
    assert.match(readme, /refresh the recorded responses/i);
    assert.match(readme, /smoke check/i);
  });

  it("names its document folders in factory.settings.json, not in the factory", () => {
    const settings = JSON.parse(readFileSync("factory.settings.json", "utf8"));
    assert.deepEqual(settings.docFolders, ["docs"]);
  });
});
