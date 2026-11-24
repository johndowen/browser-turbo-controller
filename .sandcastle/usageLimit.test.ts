import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isUsageLimit, shouldRecordFailure } from "./usageLimit.ts";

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

describe("usage limit and the Port record", () => {
  it("A test shows a ticket interrupted by an agent usage limit is not recorded as `Failed`, and its record is left as it was, so the later run that finishes it overwrites it", () => {
    assert.equal(
      shouldRecordFailure(
        new Error("Claude AI usage limit reached|1760000000"),
      ),
      false,
    );
    assert.equal(shouldRecordFailure(new Error("gate failed")), true);
  });
});
