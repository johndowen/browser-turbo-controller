import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  mergedProblem,
  openNotice,
  pickPullRequest,
  statusLine,
} from "./branchPullRequest.ts";
import { type Facts, problemsFor } from "./preflight.ts";

const healthy: Facts = {
  branch: "feature/example",
  dirty: false,
  containsOriginMain: true,
  githubToken: "ok",
  claudeAuth: true,
  sandbox: "docker",
  docker: true,
  image: true,
};

describe("branch pull request in preflight", () => {
  it("passes a branch with no pull request", () => {
    assert.deepEqual(problemsFor(healthy, "i"), []);
    assert.equal(openNotice(null), null);
    assert.equal(statusLine(null), "pull request: none");
  });

  it("refuses a branch whose pull request merged and names the fix", () => {
    const found = problemsFor(
      { ...healthy, pullRequest: { number: 12, state: "MERGED" } },
      "i",
    );
    assert.equal(found.length, 1);
    assert.match(found[0], /#12.*already merged/);
    assert.match(found[0], /scripts\/new-worktree\.sh feature\/<name>/);
  });

  it("lets a branch with an open pull request launch, saying work joins it", () => {
    const pr = { number: 7, state: "OPEN" as const };
    assert.deepEqual(problemsFor({ ...healthy, pullRequest: pr }, "i"), []);
    assert.match(openNotice(pr) ?? "", /new tickets will join pull request #7/);
    assert.equal(mergedProblem("b", pr), null);
  });

  it("shows the pull request and its state in status", () => {
    assert.match(statusLine({ number: 7, state: "OPEN" }), /#7 open/);
    assert.match(statusLine({ number: 12, state: "MERGED" }), /#12 merged/);
  });

  it("prefers an open pull request, then a merged one, from gh output", () => {
    assert.deepEqual(
      pickPullRequest(
        '[{"number":1,"state":"MERGED"},{"number":2,"state":"OPEN"}]',
      ),
      { number: 2, state: "OPEN" },
    );
    assert.deepEqual(
      pickPullRequest(
        '[{"number":1,"state":"CLOSED"},{"number":3,"state":"MERGED"}]',
      ),
      { number: 3, state: "MERGED" },
    );
    assert.equal(pickPullRequest("[]"), null);
    assert.equal(pickPullRequest("nonsense"), null);
  });
});
