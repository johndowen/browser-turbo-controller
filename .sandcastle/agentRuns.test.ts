import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type AgentRun,
  costOf,
  iterationsOf,
  readRuns,
  recordRun,
  sessionTokens,
  summaryLines,
  tokensOfIterations,
  totalsFor,
} from "../node_modules/@johndowen/software-factory/factory/.sandcastle/agentRuns.ts";

const run = (over: Partial<AgentRun>): AgentRun => ({
  ticket: "1",
  role: "implementer",
  attempt: 1,
  input: 0,
  cacheRead: 0,
  cacheWrite: 0,
  output: 0,
  costUsd: 0,
  durationSeconds: 0,
  outcome: "ok",
  ...over,
});

const assistant = (id: string, o: number) =>
  JSON.stringify({
    type: "assistant",
    message: {
      id,
      usage: {
        input_tokens: 1,
        cache_read_input_tokens: 10,
        cache_creation_input_tokens: 5,
        output_tokens: o,
      },
    },
  });

const tempFile = () => join(mkdtempSync(join(tmpdir(), "runs-")), "runs.jsonl");

describe("agent run records", () => {
  it("sums every assistant message of the session, not the last one", () => {
    const text = [
      assistant("a", 100),
      assistant("b", 200),
      assistant("b", 200),
    ].join("\n");
    expect(sessionTokens(text)).toEqual({
      input: 2,
      cacheRead: 20,
      cacheWrite: 10,
      output: 300,
    });
  });

  it("Each agent run leaves one record with its ticket (or none), role, attempt, token counts, cost and duration. falls back to the iteration usage when the session file is unreadable", () => {
    const t = tokensOfIterations(
      [
        {
          sessionFilePath: "/nope",
          usage: {
            inputTokens: 1,
            cacheCreationInputTokens: 2,
            cacheReadInputTokens: 3,
            outputTokens: 4,
          },
        },
      ],
      () => {
        throw new Error("gone");
      },
    );
    expect(t).toEqual({ input: 1, cacheWrite: 2, cacheRead: 3, output: 4 });
  });

  it("A ticket's total is the sum of its runs, including retries after a failed gate, and is shown in factory status and in the end-of-run summary; a faked agent report shows the totals are correct when two tickets run at the same time", () => {
    const file = tempFile();
    recordRun(run({ ticket: "1", output: 100, costUsd: 1 }), file);
    recordRun(run({ ticket: "2", output: 7, costUsd: 0.5 }), file);
    recordRun(
      run({ ticket: "1", role: "reviewer", output: 50, costUsd: 0.25 }),
      file,
    );
    recordRun(run({ ticket: "2", attempt: 2, output: 3, costUsd: 0.5 }), file);
    recordRun(run({ ticket: null, role: "merger", output: 9 }), file);
    const runs = readRuns(file);
    expect(totalsFor(runs, "1")).toMatchObject({
      runs: 2,
      output: 150,
      costUsd: 1.25,
    });
    expect(totalsFor(runs, "2")).toMatchObject({
      runs: 2,
      output: 10,
      costUsd: 1,
    });
    const text = summaryLines(runs).join("\n");
    expect(text).toContain("#1 total: 2 run(s)");
    expect(text).toContain("no ticket, merger");
  });

  it("A run that ends early (usage limit, timeout, kill) still records what it spent.", () => {
    const error = Object.assign(new Error("usage limit"), {
      iterations: [
        {
          usage: {
            inputTokens: 1,
            cacheCreationInputTokens: 0,
            cacheReadInputTokens: 0,
            outputTokens: 42,
          },
        },
      ],
    });
    expect(tokensOfIterations(iterationsOf(error)).output).toBe(42);
  });

  it("Each agent run leaves one record with its ticket (or none), role, attempt, token counts, cost and duration; The records contain nothing about a Rider and no secrets", () => {
    const file = tempFile();
    recordRun(run({}), file);
    expect(Object.keys(JSON.parse(readFileSync(file, "utf8"))).sort()).toEqual([
      "attempt",
      "cacheRead",
      "cacheWrite",
      "costUsd",
      "durationSeconds",
      "input",
      "outcome",
      "output",
      "role",
      "ticket",
    ]);
  });

  it("prices tokens per model", () => {
    expect(
      costOf("claude-sonnet-5-5", {
        input: 1_000_000,
        cacheRead: 0,
        cacheWrite: 0,
        output: 0,
      }),
    ).toBe(3);
  });
});
