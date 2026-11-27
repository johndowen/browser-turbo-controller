import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const pico = { id: "GHSA-fc5q-39xc-vjpf" };

describe("this project's audit exceptions", () => {
  it("the shipped exception names one advisory and expires within 30 days", () => {
    const list = JSON.parse(
      readFileSync("scripts/ci/audit-exceptions.json", "utf8"),
    );
    assert.equal(list.length, 1);
    assert.equal(list[0].advisory, pico.id);
    const days =
      (Date.parse(list[0].expires) - Date.parse("2026-11-17")) / 864e5;
    assert.ok(days <= 30);
  });
  it("the exception is recorded in the guardrails ledger", () => {
    const ledger = readFileSync("scripts/checks/guardrails.json", "utf8");
    assert.match(ledger, /audit-exceptions\.json/);
    assert.match(ledger, /#562/);
  });
});
