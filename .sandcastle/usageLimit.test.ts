import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createLimitWatch } from "./outcome.ts";

describe("usage limit and the Port record", () => {
  it("A ticket interrupted by an agent usage limit is not recorded as `Failed`: the limit comes from the agent's structured event", () => {
    const w = createLimitWatch();
    assert.equal(w.limit(), undefined);
    w.observe(
      JSON.stringify({
        type: "rate_limit_event",
        rate_limit_info: { status: "rejected" },
      }),
    );
    assert.notEqual(w.limit(), undefined);
  });
  it("a gate failure that quotes ticket text about limits is a failure, not a limit", () => {
    const w = createLimitWatch();
    w.observe(
      "Error: gate failed: A run that ends early (usage limit, rate limit, limit reached)",
    );
    assert.equal(w.limit(), undefined);
  });
});
