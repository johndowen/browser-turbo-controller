import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  missingCheckProblems,
  producedChecks,
  requiredChecksOf,
  rulesetProblems,
  withCalledWorkflows,
} from "./requiredChecks.mjs";

const caller = (name) =>
  `name: C\njobs:\n  checks:\n    name: ${name}\n    uses: ./.github/workflows/lib.yml\n`;
const lib =
  "name: L\non:\n  workflow_call:\njobs:\n  repo:\n    name: Repo checks\n    runs-on: x\n";

describe("producedChecks", () => {
  it("names a called job as caller / called", () => {
    const produced = producedChecks({
      "c.yml": caller("Checks"),
      "lib.yml": lib,
    });
    assert.deepEqual(produced, ["Checks / Repo checks"]);
  });
});

describe("missingCheckProblems", () => {
  it("names the old and the new check when a workflow change renames one", () => {
    const out = missingCheckProblems(["Repo checks"], {
      "c.yml": caller("Checks"),
      "lib.yml": lib,
    });
    assert.equal(out.length, 1);
    assert.match(out[0], /"Repo checks" renamed to "Checks \/ Repo checks"/);
  });

  it("says a check was removed when nothing resembles it", () => {
    const out = missingCheckProblems(["Gone"], { "lib.yml": lib });
    assert.match(out[0], /"Gone" no workflow produces it/);
  });
});

describe("rulesetProblems", () => {
  it("compares the ruleset with the list in both directions", () => {
    assert.deepEqual(rulesetProblems(["A"], ["A"]), []);
    assert.match(rulesetProblems(["A", "B"], ["A"])[0], /does not require "B"/);
    assert.match(rulesetProblems(["A"], ["A", "C"])[0], /requires "C"/);
  });
});

describe("this repository", () => {
  it("lists its required checks in factory.settings.json and every one is produced", () => {
    const required = requiredChecksOf(
      readFileSync("factory.settings.json", "utf8"),
    );
    assert.ok(required?.length > 0, "requiredChecks is missing");
    const dir = ".github/workflows";
    const wf = Object.fromEntries(
      readdirSync(dir).map((f) => [f, readFileSync(`${dir}/${f}`, "utf8")]),
    );
    assert.deepEqual(missingCheckProblems(required, wf), []);
  });
});

describe("producedChecks with a pinned remote call", () => {
  it("reports the same check names as a local call", () => {
    const lib =
      "name: L\non:\n  workflow_call:\njobs:\n  repo:\n    name: Repo checks\n";
    const caller = (uses) =>
      `name: C\non:\n  pull_request:\njobs:\n  checks:\n    name: Checks\n    uses: ${uses}\n`;
    const local = producedChecks({
      "c.yml": caller("./.github/workflows/lib.yml"),
      "lib.yml": lib,
    });
    const pinned = producedChecks({
      "c.yml": caller(
        "some-owner/factory-repo/.github/workflows/lib.yml@v0.0.0",
      ),
      "lib.yml": lib,
    });
    assert.deepEqual(pinned, ["Checks / Repo checks"]);
    assert.deepEqual(pinned, local);
  });
});

describe("a project that calls the pinned package workflow", () => {
  const remote = (name) =>
    `name: C\njobs:\n  checks:\n    name: ${name}\n    uses: some-owner/software-factory/.github/workflows/lib.yml@v0.2.1\n`;

  it("reports no missing required check when the package copy produces it", () => {
    const local = { "ci.yml": remote("Checks") };
    const readCalled = (name) => (name === "lib.yml" ? lib : null);
    const workflows = withCalledWorkflows(local, readCalled);
    assert.deepEqual(
      missingCheckProblems(["Checks / Repo checks"], workflows),
      [],
    );
    assert.equal(
      missingCheckProblems(["Checks / Repo checks"], local).length,
      1,
    );
  });
  it("keeps a local copy over the package's", () => {
    const local = { "ci.yml": remote("Checks"), "lib.yml": lib };
    assert.deepEqual(
      withCalledWorkflows(local, () => "x"),
      local,
    );
  });
});
