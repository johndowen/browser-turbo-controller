import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { idleSecondsFor, isIdleTimeout } from "./idleLimit.ts";
import { type Issue, runMerge, runMergeSurvivingIdle } from "./loop.ts";

const FULL_CI_WAIT_SECONDS = 11 * 60;
const issues: Issue[] = [{ id: "634", title: "t", branch: "b" }];

const silentStage = async (call: { name: string }) => {
  if (FULL_CI_WAIT_SECONDS > idleSecondsFor(call.name)) {
    throw new Error(
      `AgentIdleTimeoutError: Agent idle for ${idleSecondsFor(call.name)} seconds — no output received`,
    );
  }
  return { commits: [{ sha: "x" }] };
};

describe("merger idle limit", () => {
  it("a merger waiting silently for a full CI run is not stopped for being idle", async () => {
    const result = await runMerge({ runStage: silentStage }, issues);
    assert.equal(result.commits.length, 1);
  });
  it("an idle stop of the merger does not throw out of the loop", async () => {
    const logged: string[] = [];
    const result = await runMergeSurvivingIdle(
      {
        runStage: async () => {
          throw new Error("AgentIdleTimeoutError: Agent idle for 600 seconds");
        },
      },
      issues,
      (l) => logged.push(l),
    );
    assert.equal(result, undefined);
    assert.match(logged.join("\n"), /idle/i);
  });
  it("other merger failures still throw", async () => {
    await assert.rejects(
      runMergeSurvivingIdle(
        {
          runStage: async () => {
            throw new Error("boom");
          },
        },
        issues,
      ),
    );
  });
  it("recognises idle errors", () => {
    assert.equal(isIdleTimeout(new Error("Agent idle for 600 seconds")), true);
    assert.equal(isIdleTimeout(new Error("boom")), false);
  });
});
