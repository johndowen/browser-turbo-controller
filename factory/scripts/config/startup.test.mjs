import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { satisfies } from "./startup.mjs";

describe("satisfies", () => {
  it("accepts versions inside a range and refuses those outside", () => {
    assert.equal(satisfies("1.2.3", "^1.0.0"), true);
    assert.equal(satisfies("2.0.0", "^1.0.0"), false);
    assert.equal(satisfies("0.2.5", "~0.2.0"), true);
    assert.equal(satisfies("0.3.0", "~0.2.0"), false);
    assert.equal(satisfies("1.5.0", ">=1.0.0 <2.0.0"), true);
    assert.equal(satisfies("2.0.0", ">=1.0.0 <2.0.0"), false);
    assert.equal(satisfies("1.0.0", "1.0.0"), true);
  });

  it("refuses a range it cannot read", () => {
    assert.equal(satisfies("1.0.0", "latest"), false);
    assert.equal(satisfies("1.0.0", ""), false);
  });
});
