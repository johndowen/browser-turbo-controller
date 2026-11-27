import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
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
  it("the shipped exception names one advisory and expires within 30 days", () => {
    const list = JSON.parse(
      readFileSync("factory/scripts/ci/audit-exceptions.json", "utf8"),
    );
    assert.equal(list.length, 1);
    assert.equal(list[0].advisory, pico.id);
    const days =
      (Date.parse(list[0].expires) - Date.parse("2026-11-17")) / 864e5;
    assert.ok(days <= 30);
  });
  it("CI, which every push to main runs before the deploy, executes the audit script", () => {
    const ci = callerText();
    assert.match(
      JSON.parse(readFileSync("factory.settings.json", "utf8")).ci.commands
        .audit,
      /node factory\/scripts\/ci\/audit\.mjs/,
    );
    assert.match(factoryCi(), /commands\.audit/);
    assert.match(ci, /push:\n {4}branches: \[main\]/);
  });
  it("the exception is recorded in the guardrails ledger", () => {
    const ledger = readFileSync(
      "factory/scripts/checks/guardrails.json",
      "utf8",
    );
    assert.match(ledger, /audit-exceptions\.json/);
    assert.match(ledger, /#562/);
  });
});
