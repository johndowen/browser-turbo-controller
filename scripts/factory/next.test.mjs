import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pickNextBranch, runNext } from "./next.mjs";

const t = (branch, extra = {}) => ({
  number: 1,
  title: "x",
  labels: ["ready-for-agent", `branch:${branch}`, ...(extra.labels ?? [])],
  openBlockers: extra.openBlockers ?? 0,
});

function deps(over = {}) {
  const calls = { started: [], notes: [], logs: [] };
  let state = { failures: 0 };
  const d = {
    readState: () => state,
    writeState: (s) => {
      state = s;
    },
    today: () => "2026-11-23",
    isRunning: () => false,
    outputTokensToday: () => 0,
    dailyCap: 100,
    listTickets: () => [],
    start: async (b) => {
      calls.started.push(b);
      return true;
    },
    notify: (m) => calls.notes.push(m),
    log: (l) => calls.logs.push(l),
    ...over,
  };
  return { d, calls };
}

describe("factory next", () => {
  it("starts the ready, unblocked branch in priority order P0 to P3", async () => {
    const tickets = [
      t("feature/b", { labels: ["P2"] }),
      t("feature/a", { labels: ["P3"] }),
      t("feature/c", { labels: ["P0"], openBlockers: 1 }),
      t("feature/d", { labels: ["P1"] }),
    ];
    assert.equal(pickNextBranch(tickets), "feature/d");
    const { d, calls } = deps({ listTickets: () => tickets });
    assert.equal((await runNext(d)).action, "started");
    assert.deepEqual(calls.started, ["feature/d"]);
  });

  it("never starts a second branch, main, release, a security lane or a branch with no ready ticket", async () => {
    const running = deps({
      isRunning: () => true,
      listTickets: () => [t("feature/a")],
    });
    assert.equal((await runNext(running.d)).action, "busy");
    assert.deepEqual(running.calls.started, []);
    for (const bad of ["main", "release", "security/x"]) {
      assert.equal(pickNextBranch([t(bad)]), undefined);
    }
    assert.equal(
      pickNextBranch([{ ...t("feature/a"), labels: ["branch:feature/a"] }]),
      undefined,
    );
    assert.equal(
      pickNextBranch([t("feature/a", { labels: ["security"] })]),
      undefined,
    );
  });

  it("stops and notifies once after three failed starts in a row", async () => {
    const { d, calls } = deps({
      listTickets: () => [t("feature/a")],
      start: async () => false,
    });
    assert.equal((await runNext(d)).action, "failed");
    assert.equal((await runNext(d)).action, "failed");
    assert.equal((await runNext(d)).action, "stopped");
    assert.equal((await runNext(d)).action, "stopped");
    assert.equal(calls.notes.length, 1);
  });

  it("stops starting at the daily output token cap and notifies once", async () => {
    const { d, calls } = deps({
      listTickets: () => [t("feature/a")],
      outputTokensToday: () => 100,
    });
    assert.equal((await runNext(d)).action, "capped");
    assert.equal((await runNext(d)).action, "capped");
    assert.deepEqual(calls.started, []);
    assert.equal(calls.notes.length, 1);
  });

  it("ends quietly with one log line when nothing is ready", async () => {
    const { d, calls } = deps();
    assert.equal((await runNext(d)).action, "idle");
    assert.equal(calls.logs.length, 1);
    assert.deepEqual(calls.notes, []);
  });
});
