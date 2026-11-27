import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ownerLoginProblems } from "./ownerLogin.mjs";

describe("ownerLoginProblems", () => {
  it("fails a factory file that contains the login, case-insensitively", () => {
    const found = ownerLoginProblems("example-owner", [
      ["factory/a.mjs", "ok\nassignee: Example-Owner"],
      ["factory/b.mjs", "fine"],
    ]);
    assert.equal(found.length, 1);
    assert.match(found[0], /factory\/a\.mjs:2/);
  });

  it("does not match a longer login that merely contains it", () => {
    assert.deepEqual(
      ownerLoginProblems("abc", [["f.mjs", "abcd and x-abc"]]),
      [],
    );
  });

  it("checks nothing when no owner is configured", () => {
    assert.deepEqual(ownerLoginProblems(undefined, [["f.mjs", "abc"]]), []);
  });
});
