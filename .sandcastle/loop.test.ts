import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { GateInput } from "./gates.ts";
import { type Issue, runTicket, type StageCall } from "./loop.ts";

const issue: Issue = { id: "548", title: "t", branch: "sandcastle/issue-548" };

const passing: GateInput = {
  issueId: "548",
  reviewComment: "Screens seen: none",
  ticketBody: "## Acceptance criteria\n\n- [ ] It works\n",
  traceComment: "Traceability:\n- It works | test: works",
  ledgerComment: "Assumptions ledger: none, no outside system",
  redRuns: [],
};
const failing: GateInput = { ...passing, traceComment: "" };

function deps(
  ahead: number,
  implementerCommits: number,
  input: GateInput,
  names: string[],
) {
  return {
    retries: 0,
    factoryLog: () => {},
    commitsAhead: () => ahead,
    gateInput: () => input,
    runStage: async (call: StageCall) => {
      names.push(call.name);
      return {
        commits:
          call.name === "implementer" ? new Array(implementerCommits) : [],
      };
    },
  };
}

describe("runTicket with unmerged commits from an earlier attempt", () => {
  it("runs the reviewer and gates when the implementer makes no commits but the branch is ahead", async () => {
    const names: string[] = [];
    const result = await runTicket(deps(2, 0, passing, names), issue);
    assert.deepEqual(names, ["implementer", "reviewer"]);
    assert.ok(result.verdicts.length > 0);
  });

  it("does not hand over a branch whose gates fail, even when the implementer adds nothing", async () => {
    const names: string[] = [];
    await assert.rejects(
      runTicket(deps(2, 0, failing, names), issue),
      /FAILED/,
    );
    assert.ok(names.includes("reviewer"));
  });

  it("still skips a ticket with no commits and nothing ahead", async () => {
    const names: string[] = [];
    const result = await runTicket(deps(0, 0, failing, names), issue);
    assert.deepEqual(names, ["implementer"]);
    assert.equal(result.verdicts.length, 0);
  });
});

describe("runTicket factory log", () => {
  it("writes a start line before each step and an end line after it", async () => {
    const names: string[] = [];
    const entries: { type: string; step?: string; kind?: string }[] = [];
    await runTicket(
      {
        ...deps(2, 1, passing, names),
        factoryLog: (entry) => {
          entries.push(entry);
        },
      },
      issue,
    );
    const starts = entries.filter((e) => e.type === "start");
    assert.deepEqual(
      starts.map((e) => e.step),
      ["implementer", "reviewer", "gates"],
    );
    const firstStart = entries.findIndex((e) => e.step === "reviewer");
    assert.equal(entries[firstStart].type, "start");
    assert.ok(
      entries.some((e) => e.kind === "end" && e.step === "implementer"),
    );
    assert.ok(entries.some((e) => e.kind === "test" && e.step === "gates"));
  });
});
