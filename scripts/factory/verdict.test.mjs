import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { factoryVerdict, logSlug } from "./verdict.mjs";

const planned = [
  "Sandbox: seatbelt",
  "=== Iteration 1/10 ===",
  "  [usage] planner: 1 iteration(s), in 1",
  "Planning complete. 2 issue(s) to work in parallel:",
  "  #12: First thing → sandcastle/issue-12",
  "  #13: Second thing → sandcastle/issue-13",
].join("\n");

describe("factoryVerdict", () => {
  it("says WORKING with the agent and tickets for a running loop", () => {
    assert.equal(
      factoryVerdict({ log: planned, running: true }),
      "WORKING: implementer on #12, #13",
    );
    assert.equal(
      factoryVerdict({
        log: `${planned}\n  [usage] implementer #12: 2 iteration(s)`,
        running: true,
      }),
      "WORKING: reviewer on #12",
    );
  });

  it("says WORKING: planner before any agent has finished", () => {
    assert.equal(
      factoryVerdict({ log: "Sandbox: seatbelt\n", running: true }),
      "WORKING: planner",
    );
  });

  it("says DONE for a finished loop, with the pull request link when there is one", () => {
    const log = `${planned}\nBranches merged.\n\nAll done. REAL usage: 3`;
    assert.equal(
      factoryVerdict({ log, running: false }),
      "DONE: ready to ship",
    );
    assert.equal(
      factoryVerdict({
        log,
        running: false,
        pullRequestUrl: "https://x/pull/1",
      }),
      "DONE: https://x/pull/1",
    );
  });

  it("says STOPPED with the error line for a failed loop", () => {
    const log = `${planned}\nError: sandbox exploded\n    at run (main.ts:1)\n    at x (y.ts:2)`;
    assert.equal(
      factoryVerdict({ log, running: false }),
      "STOPPED: Error: sandbox exploded",
    );
    assert.equal(
      factoryVerdict({ log: "preflight: token missing\n", running: false }),
      "STOPPED: preflight: token missing",
    );
  });

  it("says STOPPED when a dead loop left no log", () => {
    assert.match(factoryVerdict({ log: "", running: false }), /^STOPPED: /);
  });
});

describe("logSlug", () => {
  it("makes a branch safe for a file name", () => {
    assert.equal(logSlug("feature/music-player"), "feature-music-player");
  });
});
