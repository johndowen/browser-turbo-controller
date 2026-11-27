import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { assertNeutralFile } from "../checks/neutralTest.mjs";
import { auditVerdict } from "./audit.mjs";
import { callerText, factoryCi } from "./workflowText.mjs";

const pico = {
  id: "GHSA-fc5q-39xc-vjpf",
  module: "picomatch",
  severity: "high",
};
const other = { id: "GHSA-other", module: "x", severity: "critical" };
const exc = [{ advisory: pico.id, expires: "2026-12-15", ticket: "#562" }];

describe("audit exception", () => {
  it("an unexpired exception passes", () => {
    assert.equal(auditVerdict([pico], exc, "2026-12-15").ok, true);
  });
  it("an expired exception fails and names the ticket", () => {
    const v = auditVerdict([pico], exc, "2026-12-16");
    assert.equal(v.ok, false);
    assert.match(v.failures[0], /#562/);
  });
  it("any other high advisory still fails", () => {
    assert.equal(auditVerdict([pico, other], exc, "2026-11-17").ok, false);
  });
  it("moderate advisories do not fail", () => {
    const m = { id: "m", module: "glob", severity: "moderate" };
    assert.equal(auditVerdict([m], exc, "2026-11-17").ok, true);
  });
  it("CI, which every push to main runs before the deploy, executes the audit script", () => {
    const ci = callerText();
    assert.match(
      JSON.parse(readFileSync("factory.settings.json", "utf8")).ci.commands
        .audit,
      /node "\$FACTORY_DIR\/scripts\/ci\/audit\.mjs"/,
    );
    assert.match(factoryCi(), /commands\.audit/);
    assert.match(ci, /push:\n {4}branches: \[main\]/);
  });
});

describe("factory knowledge of the app", () => {
  it("this test file names nothing that belongs to the project it runs in", () => {
    assertNeutralFile(import.meta.url);
  });
});
