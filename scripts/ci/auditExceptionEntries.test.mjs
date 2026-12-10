import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (p) =>
  readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("1217 kept scenarios", () => {
  it("1217-S6 every entry has advisory, expires and ticket", () => {
    for (const e of JSON.parse(read("scripts/ci/audit-exceptions.json"))) {
      assert.ok(e.advisory);
      assert.match(e.expires, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(e.ticket);
    }
  });
  it("1217-S3 no waived advisory remains and CI runs the audit script", () => {
    const list = JSON.parse(read("scripts/ci/audit-exceptions.json"));
    assert.deepEqual(list, []);
    assert.match(read(".github/workflows/factory-ci.yml"), /Dependency audit/);
  });
  it("1217-S7 the new tests embed no integrity strings and the ignore file has no #1217 line", () => {
    for (const f of [
      "scripts/ci/auditExceptions.test.mjs",
      "scripts/ci/auditExceptionEntries.test.mjs",
    ])
      assert.doesNotMatch(read(f), new RegExp("sha" + "512-[A-Za-z0-9+/]{20}"));
    let ignore = "";
    try {
      ignore = read(".gitleaksignore");
    } catch {}
    assert.doesNotMatch(ignore, /1217|path-to-regexp|auditException/);
  });
  it("1217-S9 existing overrides stay and no audit exception was added", () => {
    const ws = read("pnpm-workspace.yaml");
    for (const k of ["undici", "zod", "cross-spawn", "ws", "tar"])
      assert.match(ws, new RegExp(`^  ${k}(@[^:]*)?: `, "m"));
    const s = JSON.parse(read("factory.settings.json"));
    assert.match(JSON.stringify(s.audit?.exceptions), /audit-exceptions\.json/);
    assert.deepEqual(JSON.parse(read("scripts/ci/audit-exceptions.json")), []);
  });
});
