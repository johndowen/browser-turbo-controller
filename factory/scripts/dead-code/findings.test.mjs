import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertNeutralFile } from "../checks/neutralTest.mjs";
import { findingsFromKnip, findingTitle, newFindings } from "./findings.mjs";

const report = {
  issues: [
    {
      file: "libs/core/src/a.ts",
      files: [{ name: "libs/core/src/a.ts" }],
      exports: [],
      types: [],
      dependencies: [],
      devDependencies: [],
    },
    {
      file: "libs/web/src/b.ts",
      files: [],
      exports: [{ name: "foo" }],
      types: [{ name: "Bar" }],
      dependencies: [],
      devDependencies: [],
    },
    {
      file: "libs/web/package.json",
      files: [],
      exports: [],
      types: [],
      dependencies: [{ name: "uplot" }],
      devDependencies: [{ name: "vite" }],
    },
  ],
};

describe("dead code findings", () => {
  const findings = findingsFromKnip(report);
  it("lists unused files, exports and dependencies across both packages", () => {
    assert.deepEqual(findings.map(findingTitle), [
      "Dead code: unused dependency uplot in libs/web/package.json",
      "Dead code: unused dev dependency vite in libs/web/package.json",
      "Dead code: unused export foo in libs/web/src/b.ts",
      "Dead code: unused file libs/core/src/a.ts",
      "Dead code: unused type export Bar in libs/web/src/b.ts",
    ]);
  });
  it("does not file a second ticket for a finding that already has an open one", () => {
    const open = ["Dead code: unused export foo in libs/web/src/b.ts"];
    const fresh = newFindings(findings, open);
    assert.equal(fresh.length, 4);
    assert.ok(!fresh.some((f) => f.name === "foo"));
  });
  it("reports nothing for an empty report", () => {
    assert.deepEqual(findingsFromKnip({ issues: [] }), []);
  });
});

describe("factory knowledge of the app", () => {
  it("this test file names nothing that belongs to the project it runs in", () => {
    assertNeutralFile(import.meta.url);
  });
});
