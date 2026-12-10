import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (p) =>
  readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

const isVulnerable = (v) => {
  const [a, b, c] = v.split(".").map(Number);
  if (a === 0) return b === 1 ? c < 10 : b === 2;
  if (a === 1) return true;
  if (a === 2) return true;
  if (a === 3) return b <= 2;
  if (a === 4 || a === 5) return true;
  if (a === 6) return b < 3;
  if (a === 7) return true;
  return false;
};

describe("1217-S1 lockfile holds no vulnerable path-to-regexp", () => {
  const lock = read("pnpm-lock.yaml");
  it("1217-S1 no version in a vulnerable range, 6.1.0 entry gone", () => {
    const versions = new Set();
    for (const m of lock.matchAll(/path-to-regexp@(\d+\.\d+\.\d+)/g))
      versions.add(m[1]);
    for (const m of lock.matchAll(/^\s+path-to-regexp: (\d+\.\d+\.\d+)\s*$/gm))
      versions.add(m[1]);
    const bad = [...versions].filter(isVulnerable);
    assert.deepEqual(bad, [], `vulnerable path-to-regexp: ${bad.join(", ")}`);
    assert.ok(!/^ {2}path-to-regexp@6\.1\.0:/m.test(lock));
  });
  it("1217-S1 @vercel/node depends on path-to-regexp 6.3.0", () => {
    const block =
      lock.split(/^ {2}'?@vercel\/node@31\.0\.0\([^\n]*:\n/m)[1] ?? "";
    const m = block.match(/^ {6}path-to-regexp: (\S+)/m);
    assert.equal(m?.[1], "6.3.0");
  });
});

describe("1217-S2 / S6 audit exceptions", () => {
  const list = JSON.parse(read("scripts/ci/audit-exceptions.json"));
  it("1217-S2 is an array without the withdrawn or fixed advisories", () => {
    assert.ok(Array.isArray(list));
    const ids = list.map((e) => e.advisory);
    assert.ok(!ids.includes("GHSA-fc5q-39xc-vjpf"));
    assert.ok(!ids.includes("GHSA-9wv6-86v2-598j"));
    const s = JSON.parse(read("factory.settings.json"));
    assert.match(JSON.stringify(s.audit?.exceptions), /audit-exceptions\.json/);
  });
  it("1217-S6 every entry has advisory, expires and ticket", () => {
    for (const e of list) {
      assert.ok(e.advisory);
      assert.match(e.expires, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(e.ticket);
    }
  });
});

describe("1217-S4 / S5 wiring", () => {
  it("1217-S4 test:factory runs this file", () => {
    assert.match(
      JSON.parse(read("package.json")).scripts["test:factory"],
      /scripts\/ci\/auditExceptions\.test\.mjs/,
    );
  });
  it("1217-S5 guardrail records the removal under #1217", () => {
    const g = JSON.parse(read("scripts/checks/guardrails.json"));
    const list = Array.isArray(g)
      ? g
      : (g.guardrails ?? g.rules ?? Object.values(g).find(Array.isArray));
    const e = list.find(
      (x) =>
        x.name ===
        "The dependency audit waives only a named, expiring advisory",
    );
    assert.match(e.incident, /#1217/);
    assert.doesNotMatch(e.incident, /expires 2026-12-15/);
  });
});
