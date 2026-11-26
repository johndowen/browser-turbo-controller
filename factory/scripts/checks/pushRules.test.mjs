import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pushProblems } from "./pushRules.mjs";

describe("pushRules", () => {
  it("allows pushing the own branch", () => {
    assert.deepEqual(
      pushProblems("x.sh", 'git push origin "HEAD:refs/heads/$branch"'),
      [],
    );
  });
  it("fails a push of main", () => {
    assert.equal(pushProblems("x.sh", "git push origin main").length, 1);
    assert.equal(
      pushProblems("x.ts", 'execFileSync("git", ["push", "origin", "main"])')
        .length,
      1,
    );
  });
  it("fails a forced push", () => {
    assert.equal(
      pushProblems("x.sh", "git push --force origin HEAD:refs/heads/$branch")
        .length,
      1,
    );
  });
  it("requires ship.mjs to refuse main", () => {
    assert.equal(
      pushProblems("factory/scripts/factory/ship.mjs", "echo hi").length,
      1,
    );
    assert.deepEqual(
      pushProblems("factory/scripts/factory/ship.mjs", 'branch === "main"'),
      [],
    );
  });
});
