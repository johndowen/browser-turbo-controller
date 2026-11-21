import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runStageRetryingStall } from "./stall.ts";
import {
  describeState,
  describeStranded,
  type SupervisorState,
  strandedBranches,
  supervise,
} from "./supervisor.ts";

function harness(opts: {
  exits: { code: number; tail?: string }[];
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
        return { code: e.code, tail: e.tail ?? "" };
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

describe("silent agent", () => {
  const call = { name: "implementer", promptFile: "p" } as const;
  const idle = () =>
    new Error("AgentIdleTimeoutError: Agent idle for 600 seconds");
  it("retries a silent agent once and tells the owner", async () => {
    const notes: string[] = [];
    let n = 0;
    const r = await runStageRetryingStall(
      {
        ticket: "7",
        notify: (m) => notes.push(m),
        run: async () => {
          if (n++ === 0) throw idle();
          return { commits: [{}] };
        },
      },
      call,
    );
    assert.equal(r.commits.length, 1);
    assert.match(notes[0] ?? "", /#7.*retrying once/);
  });
  it("fails only that ticket with its reason when still silent", async () => {
    const notes: string[] = [];
    await assert.rejects(
      runStageRetryingStall(
        {
          ticket: "7",
          notify: (m) => notes.push(m),
          run: async () => {
            throw idle();
          },
        },
        call,
      ),
      /ticket #7 marked failed.*silent/,
    );
    assert.match(notes.at(-1) ?? "", /#7 failed/);
  });
  it("does not swallow other errors", async () => {
    await assert.rejects(
      runStageRetryingStall(
        {
          ticket: "7",
          notify: () => {},
          run: async () => {
            throw new Error("nope");
          },
        },
        call,
      ),
      /nope/,
    );
  });
});
