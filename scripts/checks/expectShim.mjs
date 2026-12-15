import assert from "node:assert/strict";

export const expect = (actual) => ({
  toEqual: (e) => assert.deepEqual(actual, e),
  toBe: (e) => assert.equal(actual, e),
  toContain: (e) =>
    assert.ok(
      typeof actual === "string" ? actual.includes(e) : actual.includes(e),
    ),
  toHaveLength: (n) => assert.equal(actual.length, n),
  toMatch: (re) => assert.match(actual, re),
  toBeGreaterThan: (n) => assert.ok(actual > n),
  toBeLessThan: (n) => assert.ok(actual < n),
});
