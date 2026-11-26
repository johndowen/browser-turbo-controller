import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  factoryVerdict,
  logSlug,
  logsOfBranch,
  loopRunningIn,
  previewLabel,
} from "./verdict.mjs";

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

  it("says why the loop did not ship in the DONE verdict", () => {
    const log = `${planned}\nBranches merged.\n\nShip: not shipped: x is behind origin/main. Merge origin/main into it.\n\nAll done. REAL usage: 3`;
    assert.equal(
      factoryVerdict({ log, running: false }),
      "DONE: not shipped: x is behind origin/main. Merge origin/main into it.",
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

describe("two checkouts", () => {
  it("status in one checkout never reads the other checkout's log", () => {
    const files = [
      "/h/sandcastle-run-feature-a-20261121-010101.log",
      "/h/sandcastle-run-feature-b-20261121-020202.log",
      "/h/sandcastle-run-feature-a-20261120-010101.log",
    ];
    assert.deepEqual(logsOfBranch("feature/a", files), [
      "/h/sandcastle-run-feature-a-20261121-010101.log",
      "/h/sandcastle-run-feature-a-20261120-010101.log",
    ]);
    assert.deepEqual(logsOfBranch("feature/c", files), []);
  });

  it("status in one checkout never reports the other's loop as RUNNING", () => {
    const loops = [{ cwd: "/work/other" }];
    assert.equal(loopRunningIn("/work/mine", loops), false);
    assert.equal(loopRunningIn("/work/other", loops), true);
  });
});

describe("ticket preview label", () => {
  it("labels the preview as what the next launch would pick up", () => {
    assert.equal(previewLabel, "next launch would pick up:");
  });
});

describe("factory README verdict line", () => {
  it("README describes the WORKING, DONE and STOPPED verdict line", async () => {
    const { readFileSync } = await import("node:fs");
    const readme = readFileSync(
      new URL("../../../scripts/factory/README.md", import.meta.url),
      "utf8",
    );
    assert.match(readme, /The verdict line/);
    assert.match(readme, /WORKING: <agent> on #<ticket>/);
    assert.match(readme, /DONE: ready to ship/);
    assert.match(readme, /STOPPED: <the error line>/);
  });
});
