import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readSecurityOwner, securityOwnerProblem } from "./settings.mjs";

describe("securityOwnerProblem", () => {
  it("accepts a login", () => {
    assert.equal(
      securityOwnerProblem('{"securityOwner":"example-owner"}'),
      null,
    );
  });

  it("rejects missing, empty, malformed and non-login owners", () => {
    for (const text of [
      "{}",
      '{"securityOwner":""}',
      '{"securityOwner":"  "}',
      '{"securityOwner":42}',
      '{"securityOwner":"not a login"}',
      "not json",
      "",
    ]) {
      assert.ok(securityOwnerProblem(text), text);
    }
  });

  it("makes readers throw instead of falling back", () => {
    assert.throws(() => readSecurityOwner("{}"), /securityOwner/);
  });
});
