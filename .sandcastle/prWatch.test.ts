import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  fixTicketBody,
  type Stage,
  type Verdict,
  type WatchDeps,
  watchPullRequest,
} from "./prWatch.ts";

function stub(verdicts: Verdict[], overrides: Partial<WatchDeps> = {}) {
  const log: string[] = [];
  const stages: Stage[] = [];
  const queue = [...verdicts];
  const deps: WatchDeps = {
    decide: async () => queue.shift() ?? { kind: "wait", reason: "" },
    merge: async () => {
      log.push("merge");
    },
    releaseResult: async () => ({ ok: true, detail: "ok" }),
    fileTicket: async (c) => {
      log.push(`ticket:${c}`);
    },
    fixAndShip: async () => {
      log.push("fix");
    },
    notifyOwner: async (m) => {
      log.push(`notify:${m}`);
    },
    setStage: (s) => {
      stages.push(s);
    },
    sleep: async () => {},
    ...overrides,
  };
  return { deps, log, stages };
}

const green: Verdict = { kind: "merge", reason: "" };
const red: Verdict = { kind: "block", reason: "unit-tests" };

describe("watchPullRequest", () => {
  it("green: merges and watches the release", async () => {
    const { deps, log, stages } = stub([green]);
    assert.equal(await watchPullRequest(deps), "released");
    assert.ok(log.includes("merge"));
    assert.equal(stages.at(-1), "released");
  });

  it("red then green: files one ticket, fixes, then merges", async () => {
    const { deps, log } = stub([red, green]);
    assert.equal(await watchPullRequest(deps), "released");
    assert.deepEqual(
      log.filter((l) => !l.startsWith("notify")),
      ["ticket:unit-tests", "fix", "merge"],
    );
  });

  it("red past the limit: escalates naming the check, never merges", async () => {
    const { deps, log } = stub([red, red, red, red]);
    assert.equal(await watchPullRequest(deps), "red-past-limit");
    assert.ok(!log.includes("merge"));
    assert.equal(log.filter((l) => l.startsWith("ticket")).length, 3);
    assert.ok(log.at(-1)?.includes("unit-tests"));
  });

  it("hung CI ends at the limit and escalates", async () => {
    const { deps, log } = stub([], { ciLimitSeconds: 90, pollSeconds: 30 });
    assert.equal(await watchPullRequest(deps), "hung");
    assert.ok(!log.includes("merge"));
    assert.ok(log.at(-1)?.includes("hung"));
  });

  it("one-way door is never merged and the owner is told why", async () => {
    const { deps, log } = stub([{ kind: "hold", reason: "migrates data" }]);
    assert.equal(await watchPullRequest(deps), "one-way");
    assert.ok(!log.includes("merge"));
    assert.ok(log.at(-1)?.includes("migrates data"));
  });

  it("failed release stops and tells the owner", async () => {
    const { deps, log, stages } = stub([green], {
      releaseResult: async () => ({ ok: false, detail: "Deploy run 9 failed" }),
    });
    assert.equal(await watchPullRequest(deps), "release-failed");
    assert.equal(stages.at(-1), "needs the owner");
    assert.ok(log.at(-1)?.includes("Deploy run 9"));
  });

  it("hands the failing job's name and error to the fixer, then waits again; past the limit the owner is told which job is red", async () => {
    const redErr: Verdict = {
      kind: "block",
      reason: "e2e-phone",
      error: "expected 1 got 2",
    };
    const { deps, log } = stub([redErr, redErr, redErr, redErr], {
      fixAndShip: async (name, error) => {
        log.push(`fix:${name}:${error}`);
      },
    });
    assert.equal(await watchPullRequest(deps), "red-past-limit");
    assert.equal(
      log.filter((l) => l === "fix:e2e-phone:expected 1 got 2").length,
      3,
    );
    assert.ok(!log.includes("merge"));
    assert.ok(log.at(-1)?.includes("e2e-phone"));
  });

  it("never merges while a job is pending", async () => {
    const { deps, log } = stub([], { ciLimitSeconds: 60, pollSeconds: 30 });
    await watchPullRequest(deps);
    assert.ok(!log.includes("merge"));
  });

  it("the fix ticket carries the error and forbids skipping, deleting or weakening a test", () => {
    const body = fixTicketBody("pr/1", "e2e-phone", "boom");
    assert.ok(body.includes("boom"));
    assert.ok(body.includes("e2e-phone"));
    assert.match(body, /without skipping, deleting or weakening any test/);
  });
});
