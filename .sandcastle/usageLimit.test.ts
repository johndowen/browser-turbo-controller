import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isUsageLimit } from "./usageLimit.ts";

describe("isUsageLimit", () => {
  it("recognises the usage-limit message", () => {
    assert.equal(
      isUsageLimit(new Error("Claude AI usage limit reached|1760000000")),
      true,
    );
    assert.equal(isUsageLimit("You've hit your limit"), true);
  });
  it("does not treat other failures as a usage limit", () => {
    assert.equal(isUsageLimit(new Error("docker: image not found")), false);
    assert.equal(isUsageLimit(undefined), false);
  });
});
