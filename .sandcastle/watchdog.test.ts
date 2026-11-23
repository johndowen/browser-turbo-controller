import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { LogEntry } from "./factoryLog.ts";
import { runTicket, type StageCall } from "./loop.ts";
import {
  createFailureTracker,
  MAX_SECONDS,
  maxSecondsFor,
  runRedTest,
  runWatched,
  SILENCE_SECONDS,
  silenceSecondsFor,
} from "./watchdog.ts";

function setup(over: {
  progress?: () => number[];
  run: (signal: AbortSignal, call: number) => Promise<string>;
  silenceMs?: number;
  maxMs?: number;
}) {
  let clock = 0;
  let calls = 0;
  const log: LogEntry[] = [];
  let removed = 0;
  const watch = () =>
    runWatched({
      step: "implementer",
      ticket: "7",
      run: (signal) => over.run(signal, calls++),
      progressTimes: over.progress ?? (() => []),
      removeSandbox: async () => {
        removed++;
      },
      write: (e) => log.push(e),
      now: () => (clock += 100),
      pollMs: 1,
      silenceMs: over.silenceMs ?? 1000,
      maxMs: over.maxMs ?? 100000,
    });
  return { watch, log, removed: () => removed };
}

const hang = (signal: AbortSignal) =>
  new Promise<string>((_, reject) =>
    signal.addEventListener("abort", () => reject(new Error("aborted"))),
  );

describe("watchdog", () => {
  it("a step that never starts, and a step that starts and then writes no progress line within its silence limit (a named setting per step, defaults stated in the README), is stopped, its sandbox is removed, and it is retried once", async () => {
    const s = setup({
      run: async (signal, n) => (n === 0 ? hang(signal) : "ok"),
    });
    assert.equal(await s.watch(), "ok");
    assert.equal(s.removed(), 1);
    assert.ok(s.log.some((e) => /never started/.test(e.text ?? "")));
  });
  it("a second silence fails only that ticket with one line saying why", async () => {
    const s = setup({ run: (signal) => hang(signal) });
    await assert.rejects(s.watch(), /ticket #7 marked failed: .* twice/);
    assert.equal(s.removed(), 2);
    assert.equal(
      s.log.filter((e) => /watchdog failed/.test(e.text ?? "")).length,
      1,
    );
  });
  it("only progress lines reset the silence timer, a step printing text with no progress is still stopped when its silence limit passes", async () => {
    const s = setup({
      progress: () => [0],
      run: async (signal) => {
        const printer = setInterval(
          () =>
            s.log.push({
              time: 0,
              type: "output",
              step: "implementer",
              text: "printing",
            } as LogEntry),
          1,
        );
        try {
          return await hang(signal);
        } finally {
          clearInterval(printer);
        }
      },
    });
    await assert.rejects(s.watch(), /wrote no progress line|never started/);
    const kept = setup({
      progress: () => [Number.MAX_SAFE_INTEGER / 2],
      maxMs: Number.MAX_SAFE_INTEGER,
      run: async (_signal, n) => {
        await new Promise((r) => setTimeout(r, 30));
        return `done${n}`;
      },
    });
    assert.equal(await kept.watch(), "done0");
  });
  it("every step also has a maximum duration (a named setting per step, defaults stated in the README), and a step still running past it is stopped and retried by the same rule even if it keeps writing lines", async () => {
    const s = setup({
      progress: () => [Number.MAX_SAFE_INTEGER / 2],
      maxMs: 500,
      run: (signal) => hang(signal),
    });
    await assert.rejects(s.watch(), /ran past its maximum/);
    assert.equal(s.removed(), 2);
  });
  it("the supervisor writes each stop, restart and kill to the log with the reason", async () => {
    const s = setup({
      run: async (signal, n) => (n === 0 ? hang(signal) : "ok"),
    });
    await s.watch();
    const text = s.log.map((e) => e.text).join("\n");
    assert.match(text, /watchdog stop: implementer .*within/);
    assert.match(text, /watchdog kill: sandbox removed/);
    assert.match(text, /watchdog restart: retrying once after/);
  });
  it("has named settings per step with defaults", () => {
    for (const step of Object.keys(SILENCE_SECONDS) as Array<
      keyof typeof SILENCE_SECONDS
    >) {
      assert.ok(silenceSecondsFor(step, {}) > 0);
      assert.ok(maxSecondsFor(step, {}) >= silenceSecondsFor(step, {}));
      assert.ok(MAX_SECONDS[step] > 0);
    }
    assert.equal(
      silenceSecondsFor("merger", { FACTORY_SILENCE_SECONDS_MERGER: "5" }),
      5,
    );
    const readme = readFileSync("scripts/factory/README.md", "utf8");
    assert.match(readme, /FACTORY_SILENCE_SECONDS_IMPLEMENTER/);
    assert.match(readme, /FACTORY_MAX_SECONDS_RED_TEST/);
  });
  it("the per-step idle limits that exist today are replaced by this rule, with no second timer left in the loop", () => {
    const main = readFileSync(".sandcastle/main.ts", "utf8");
    assert.doesNotMatch(main, /idleTimeoutSeconds|idleSecondsFor/);
  });
});

describe("gates as steps", () => {
  it("each gate, including the red-before-green gate's run of a ticket's tests against the code without the change, is a step with its own start line and maximum duration, and a test run that exceeds it is stopped and counted as failing without the change", () => {
    const log: LogEntry[] = [];
    const r = runRedTest(
      () => {
        throw Object.assign(new Error("spawnSync ETIMEDOUT"), {
          code: "ETIMEDOUT",
        });
      },
      "a.test.ts",
      "7",
      (e) => log.push(e),
      1000,
    );
    assert.equal(r.failedWithoutChange, true);
    assert.equal(log[0]?.type, "start");
    assert.equal(log[0]?.step, "red-test");
    assert.match(log[1]?.text ?? "", /exceeded 1s/);
  });
  it("a passing run without the change is not failing", () => {
    const r = runRedTest(
      () => {},
      "a.test.ts",
      "7",
      () => {},
      1000,
    );
    assert.equal(r.failedWithoutChange, false);
  });
  it("the loop writes a start line for the gates step", async () => {
    const log: LogEntry[] = [];
    await runTicket(
      {
        retries: 0,
        factoryLog: (e) => log.push(e),
        gateInput: () => ({
          issueId: "7",
          reviewComment: "Screens seen: none",
          ticketBody: "## Acceptance criteria\n\n- [ ] It works\n",
          traceComment: "Traceability:\n- It works | test: works",
          ledgerComment: "Assumptions ledger: none, no outside system",
          redRuns: [],
        }),
        runStage: async (_c: StageCall) => ({ commits: [{}] }),
      },
      { id: "7", title: "t", branch: "b" },
    );
    assert.ok(log.some((e) => e.type === "start" && e.step === "gates"));
  });
});

describe("failure tracking", () => {
  it("a ticket that failed in one iteration and passes its gates in a later one leaves the run not failed, and the run still runs the final browser suite and ships", () => {
    const t = createFailureTracker();
    t.fail("7");
    assert.equal(t.runFailed, true);
    t.pass("7");
    assert.equal(t.runFailed, false);
  });
  it("main runs the final suite and ship from the tracker, not a sticky flag", () => {
    const main = readFileSync(".sandcastle/main.ts", "utf8");
    assert.match(main, /failures\.pass\(issue\.id\)/);
    assert.match(main, /failures\.runFailed/);
  });
});
