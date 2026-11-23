import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { writeFactoryLog } from "./factoryLog.ts";
import { type Issue, runTicket, type StageCall } from "./loop.ts";

const issue: Issue = { id: "692", title: "t", branch: "sandcastle/issue-692" };
const gateInput = {
  issueId: "692",
  reviewComment: "Screens seen: none",
  ticketBody: "## Acceptance criteria\n\n- [ ] It works\n",
  traceComment: "Traceability:\n- It works | test: works",
  ledgerComment: "Assumptions ledger: none, no outside system",
  redRuns: [],
};

function collect() {
  const lines: Record<string, string | undefined>[] = [];
  return {
    lines,
    factoryLog: (e: Record<string, string | undefined>) => lines.push(e),
  };
}

describe("factory log written by the loop", () => {
  it("writes a start line before launching a step, even one that never begins", async () => {
    const { lines, factoryLog } = collect();
    const order: string[] = [];
    await assert.rejects(
      runTicket(
        {
          retries: 0,
          factoryLog: (e) => {
            order.push(`log:${e.type}`);
            factoryLog(e);
          },
          gateInput: () => gateInput,
          runStage: async () => {
            order.push("run");
            throw new Error("never began");
          },
        },
        issue,
      ),
      /never began/,
    );
    assert.deepEqual(order.slice(0, 2), ["log:start", "run"]);
    assert.equal(lines[0]?.step, "implementer");
    assert.equal(lines[0]?.ticket, "692");
  });

  it("writes command, commit, test and end progress lines", async () => {
    const { lines, factoryLog } = collect();
    await runTicket(
      {
        retries: 0,
        factoryLog,
        gateInput: () => gateInput,
        runStage: async (c: StageCall) => ({
          commits: c.name === "implementer" ? [{ sha: "abc" }] : [],
        }),
      },
      issue,
    );
    const kinds = lines.filter((l) => l.type === "progress").map((l) => l.kind);
    for (const k of ["command", "commit", "test", "end"]) {
      assert.ok(kinds.includes(k), k);
    }
  });
});

describe("factory log file", () => {
  it("is append only and every line carries a type", () => {
    const file = join(mkdtempSync(join(tmpdir(), "flog-")), "f.log");
    writeFactoryLog({ type: "start", step: "implementer", ticket: "1" }, file);
    const first = readFileSync(file, "utf8");
    writeFactoryLog(
      {
        type: "progress",
        kind: "commit",
        step: "implementer",
        ticket: "1",
        text: "abc",
      },
      file,
    );
    writeFactoryLog(
      { type: "output", step: "implementer", ticket: "1", text: "noise" },
      file,
    );
    const all = readFileSync(file, "utf8");
    assert.ok(all.startsWith(first));
    const types = all
      .trim()
      .split("\n")
      .map((l) => l.split(" ")[1]);
    assert.deepEqual(types, ["start", "progress", "output"]);
  });
});
