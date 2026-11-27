import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { ownerLoginProblems } from "../checks/ownerLogin.mjs";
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

  it("names no owner login itself", () => {
    const login = readSecurityOwner(
      readFileSync("factory.settings.json", "utf8"),
    );
    const me = readFileSync(new URL(import.meta.url), "utf8");
    assert.deepEqual(
      ownerLoginProblems(login, [["settings.test.mjs", me]]),
      [],
    );
  });
});
