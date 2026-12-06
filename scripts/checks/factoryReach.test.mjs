import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter((f) => f && existsSync(f));

const read = (f) => [f, readFileSync(f, "utf8")];

describe("958-S1 this repository reaches the factory only through exports and its command", () => {
  it("958-S1 no app file names a file inside the factory package", () => {
    const files = tracked.filter(
      (f) =>
        f === "package.json" ||
        f === "lefthook.yml" ||
        (f.startsWith(".github/workflows/") &&
          !/\/factory-[^/]*\.yml$/.test(f)) ||
        f.startsWith(".sandcastle/project/") ||
        (f.startsWith("scripts/") && !f.endsWith("factoryReach.test.mjs")),
    );
    const offenders = files
      .map(read)
      .filter(([, text]) =>
        /node_modules\/@johndowen\/software-factory|\$FACTORY_DIR|\$\{FACTORY_DIR\}/.test(
          text,
        ),
      )
      .map(([f]) => f);
    assert.deepEqual(offenders, []);
  });
});

describe("958-S2 this repository keeps only tests of this app", () => {
  it("958-S2 the factory-wiring test files are gone", () => {
    const gone = [
      "scripts/port/port.test.mjs",
      "scripts/ci/approvalWorkflow.test.mjs",
      "scripts/ci/deployFromMain.test.mjs",
      "scripts/ci/deployRefusesOffMain.test.mjs",
      "scripts/ci/promotedDeploy.test.mjs",
      "scripts/checks/projectLayer.test.mjs",
      "scripts/checks/ticketBranch.test.mjs",
      ".sandcastle/project/spotifyEnv.test.ts",
    ];
    assert.deepEqual(
      gone.filter((f) => existsSync(f)),
      [],
    );
  });
});
