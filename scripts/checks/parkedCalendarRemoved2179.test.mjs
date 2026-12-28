import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";

describe("2179 the finished parking check is removed", () => {
  it("2179-S1 scripts/checks has no parkedCalendar2167.test.mjs", () => {
    assert.equal(
      existsSync(new URL("./parkedCalendar2167.test.mjs", import.meta.url)),
      false,
    );
  });
});
