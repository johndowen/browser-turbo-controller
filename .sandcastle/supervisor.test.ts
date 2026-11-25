import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FactoryOutcome } from "./outcome.ts";
import {
  decide,
  describeState,
  describeStranded,
  MAX_LIMIT_WAIT_MS,
  type SupervisorState,
  strandedBranches,
  supervise,
} from "./supervisor.ts";
import { isWatchdogFailure, StepStopped } from "./watchdog.ts";

function harness(opts: {
  exits: { code: number; tail?: string; outcome?: FactoryOutcome }[];
  open: number[];
  behind?: boolean[];
}) {
  const logs: string[] = [];
  const notes: string[] = [];
  const saved: SupervisorState[] = [];
  let merges = 0;
  let runs = 0;
  const open = [...opts.open];
  const behind = [...(opts.behind ?? [])];
  return {
    logs,
    notes,
    saved,
    merges: () => merges,
    runs: () => runs,
    deps: {
      runLoop: async () => {
        const e = opts.exits[runs++] ?? { code: 1 };
        const outcome: FactoryOutcome =
          e.outcome ??
          (e.code === 0
            ? { kind: "all-done" }
            : { kind: "interrupted", reason: "no record" });
        return { code: e.code, tail: e.tail ?? "", outcome };
      },
      openTickets: async () => open.shift() ?? 0,
      behindMain: async () => behind.shift() ?? false,
      mergeMain: async () => {
        merges++;
      },
      notify: async (m: string) => {
        notes.push(m);
      },
      save: (s: SupervisorState) => saved.push(s),
      log: (l: string) => logs.push(l),
    },
  };
}

describe("supervisor", () => {
  it("restarts a loop that exits with open tickets and logs the reason", async () => {
    const h = harness({
      exits: [{ code: 1, tail: "docker cp failed" }, { code: 0 }],
      open: [2, 2, 2, 0],
    });
    const end = await supervise(h.deps);
    assert.equal(h.runs(), 2);
    assert.match(
      h.logs.join("\n"),
      /restart 1 because loop exited with code 1: docker cp failed/,
    );
    assert.equal(end.state, "finished");
  });
  it("merges main in before restarting when the branch is behind", async () => {
    const h = harness({
      exits: [{ code: 1 }, { code: 0 }],
      open: [2, 2, 2, 0],
      behind: [true],
    });
    await supervise(h.deps);
    assert.equal(h.merges(), 1);
    assert.match(h.logs.join("\n"), /merged main in/);
  });
  it("stops after three failed restarts in a row and notifies the owner with the reason", async () => {
    const h = harness({
      exits: [
        { code: 1, tail: "boom" },
        { code: 1, tail: "boom" },
        { code: 1, tail: "boom" },
        { code: 1 },
      ],
      open: [3, 3, 3, 3, 3, 3, 3, 3],
    });
    const end = await supervise(h.deps);
    assert.equal(end.state, "gave-up");
    assert.equal(h.runs(), 3);
    assert.equal(h.notes.length, 1);
    assert.match(h.notes[0] ?? "", /3 failed restarts in a row.*boom/);
  });
  it("ends without restarting when no open tickets remain", async () => {
    const h = harness({ exits: [{ code: 0 }], open: [1, 0] });
    const end = await supervise(h.deps);
    assert.equal(h.runs(), 1);
    assert.equal(end.state, "finished");
    assert.equal(end.restarts, 0);
  });
  it("status text shows state, last restart and its reason", () => {
    const text = describeState({
      state: "running",
      restarts: 2,
      failuresInARow: 0,
      lastRestartAt: "2026-11-21T10:00:00Z",
      lastRestartReason: "docker cp failed",
      updatedAt: "x",
    });
    assert.match(
      text,
      /running, 2 restart.*2026-11-21T10:00:00Z.*docker cp failed/,
    );
    assert.match(describeState(undefined), /not started/);
  });
  it("lists finished but unmerged branches for status", () => {
    const names = strandedBranches([
      { name: "a", mergedIntoHead: false, ahead: 2 },
      { name: "b", mergedIntoHead: true, ahead: 1 },
      { name: "c", mergedIntoHead: false, ahead: 0 },
    ]);
    assert.deepEqual(names, ["a"]);
    assert.match(describeStranded(names), /a/);
    assert.match(describeStranded([]), /none/);
  });
});

describe("supervisor and watchdog", () => {
  it("a step stopped by the watchdog is a ticket failure, not a crash", () => {
    assert.equal(isWatchdogFailure(new Error("nope")), false);
    assert.equal(isWatchdogFailure(new StepStopped("x")), false);
  });
});

describe("supervisor usage limit", () => {
  const limit: FactoryOutcome = { kind: "usage-limit" };
  const limitAt = (resetAt: string): FactoryOutcome => ({
    kind: "usage-limit",
    resetAt,
  });
  function run(
    opts: Parameters<typeof harness>[0],
    start = Date.parse("2026-01-01T00:00:00Z"),
  ) {
    const h = harness(opts);
    const sleeps: number[] = [];
    let clock = start;
    const deps = {
      ...h.deps,
      now: () => new Date(clock),
      sleep: async (ms: number) => {
        sleeps.push(ms);
        clock += ms;
      },
    };
    return { h, sleeps, deps };
  }
  it("a loop that exits because of the usage limit is not counted as a failed restart", async () => {
    const { h, deps } = run({
      exits: [
        { code: 0, outcome: limit },
        { code: 0, outcome: limit },
        { code: 0, outcome: limit },
        { code: 0, outcome: limit },
        { code: 0 },
      ],
      open: [2, 2, 2, 2, 2, 2, 2, 2, 2, 0],
    });
    const end = await supervise(deps);
    assert.equal(end.state, "finished");
    assert.ok(h.saved.every((s) => s.failuresInARow === 0));
    assert.ok(!/failed restarts/.test(h.notes.join("\n")));
  });
  it("waits until the reset time when reported, without restarting in between", async () => {
    const { h, sleeps, deps } = run({
      exits: [
        { code: 0, outcome: limitAt("2026-01-01T02:00:00Z") },
        { code: 0 },
      ],
      open: [2, 2, 2, 0],
    });
    await supervise(deps);
    assert.deepEqual(sleeps, [2 * 3600_000]);
    assert.equal(h.runs(), 2);
  });
  it("waits with a growing delay up to a maximum when no reset time is reported", async () => {
    const exits = Array.from({ length: 8 }, () => ({
      code: 0,
      outcome: limit,
    }));
    const { h, sleeps, deps } = run({
      exits: [...exits, { code: 0 }],
      open: Array(17).fill(2).concat([0]),
    });
    await supervise(deps);
    assert.equal(h.runs(), 9);
    assert.equal(sleeps.length, 8);
    for (let i = 1; i < sleeps.length; i++)
      assert.ok(sleeps[i] >= sleeps[i - 1]);
    assert.ok(sleeps[1] > sleeps[0]);
    assert.equal(Math.max(...sleeps), MAX_LIMIT_WAIT_MS);
  });
  it("notifies once when it starts waiting and once when it resumes", async () => {
    const exits = [
      { code: 0, outcome: limit },
      { code: 0, outcome: limit },
      { code: 0, outcome: limit },
      { code: 0 },
    ];
    const { h, deps } = run({ exits, open: Array(8).fill(2).concat([0]) });
    await supervise(deps);
    assert.equal(h.notes.length, 2);
    assert.match(h.notes[0], /waiting for the usage limit/);
    assert.match(h.notes[1], /resuming/);
  });
  it("restarts the loop after the wait so unfinished tickets are picked up again", async () => {
    const { h, deps } = run({
      exits: [
        { code: 0, outcome: limitAt("2026-01-01T01:00:00Z") },
        { code: 0 },
      ],
      open: [3, 3, 3, 0],
    });
    const end = await supervise(deps);
    assert.equal(h.runs(), 2);
    assert.equal(end.state, "finished");
  });
  it("status says the factory is waiting for the usage limit and until when", async () => {
    const { h, deps } = run({
      exits: [
        { code: 0, outcome: limitAt("2026-01-01T01:00:00Z") },
        { code: 0 },
      ],
      open: [3, 3, 3, 0],
    });
    await supervise(deps);
    const waiting = h.saved.find((s) => s.state === "waiting-usage-limit");
    assert.match(
      describeState(waiting),
      /waiting for the usage limit until 2026-01-01T01:00:00.000Z/,
    );
  });
});

describe("supervisor decides from the typed outcome only", () => {
  const phrases = "usage limit reached rate limit limit reached";
  it("the same loop output with a different outcome gives a different decision", async () => {
    const waiting = harness({
      exits: [
        { code: 0, tail: phrases, outcome: { kind: "usage-limit" } },
        { code: 0 },
      ],
      open: [2, 2, 2, 0],
    });
    await supervise({ ...waiting.deps, sleep: async () => {} });
    assert.ok(waiting.saved.some((s) => s.state === "waiting-usage-limit"));
    const failing = harness({
      exits: [
        {
          code: 0,
          tail: phrases,
          outcome: { kind: "tickets-failed", failed: 1 },
        },
        { code: 0 },
      ],
      open: [2, 2, 2, 0],
    });
    await supervise(failing.deps);
    assert.ok(!failing.saved.some((s) => s.state === "waiting-usage-limit"));
    assert.equal(failing.saved.at(-1)?.failuresInARow, 0);
    assert.ok(failing.saved.some((s) => s.failuresInARow === 1));
  });
  it("output text alone never makes a wait", async () => {
    const h = harness({
      exits: [
        { code: 1, tail: phrases },
        { code: 1, tail: phrases },
        { code: 1, tail: phrases },
      ],
      open: Array(9).fill(2),
    });
    const end = await supervise(h.deps);
    assert.equal(end.state, "gave-up");
    assert.ok(!h.saved.some((s) => s.state === "waiting-usage-limit"));
  });
  it("only real failures count towards the three, a limit wait between them does not", async () => {
    const h = harness({
      exits: [
        { code: 1 },
        { code: 0, outcome: { kind: "usage-limit" } },
        { code: 1 },
        { code: 0, outcome: { kind: "usage-limit" } },
        { code: 1 },
      ],
      open: Array(15).fill(2),
    });
    const end = await supervise({ ...h.deps, sleep: async () => {} });
    assert.equal(end.state, "gave-up");
    assert.equal(h.runs(), 5);
  });
  it("an outcome that needs the owner stops and notifies without restarting", async () => {
    const h = harness({
      exits: [
        { code: 1, outcome: { kind: "needs-owner", reason: "Docker is down" } },
      ],
      open: [2, 2],
    });
    const end = await supervise(h.deps);
    assert.equal(end.state, "needs-owner");
    assert.equal(h.runs(), 1);
    assert.match(h.notes[0] ?? "", /Docker is down/);
  });
  it("every outcome kind has a decision, and the compiler rejects a kind without one", () => {
    const kinds: FactoryOutcome[] = [
      { kind: "all-done" },
      { kind: "tickets-failed", failed: 1 },
      { kind: "usage-limit" },
      { kind: "needs-owner", reason: "x" },
      { kind: "interrupted", reason: "x" },
    ];
    for (const k of kinds) assert.ok(decide(k));
  });
  it("status shows the typed outcome of the last run", async () => {
    const h = harness({
      exits: [
        { code: 1, outcome: { kind: "tickets-failed", failed: 2 } },
        { code: 0 },
      ],
      open: [3, 3, 3, 0],
    });
    await supervise(h.deps);
    const mid = h.saved.find((s) => s.lastOutcome?.kind === "tickets-failed");
    assert.match(describeState(mid), /last run: 2 ticket\(s\) failed/);
  });
});
