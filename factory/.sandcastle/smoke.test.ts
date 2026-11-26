import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { gates } from "./gates.ts";
import { checkPrompt } from "./loop.ts";
import { promptPath } from "./promptSlots.ts";
import { smoke } from "./smoke.ts";

describe("factory loop smoke check", () => {
  it("drives plan, implement, review, every gate and merge without a real agent", async () => {
    const stages = await smoke();
    assert.deepEqual(stages, ["planner", "implementer", "reviewer", "merger"]);
  });

  it("fails and names the prompt when a prompt uses an argument that is not passed", async () => {
    const readPrompt = (file: string) =>
      readFileSync(file, "utf8").replace("{{BRANCH}}", "{{EMPTY_ARG}}");
    await assert.rejects(
      smoke({ readPrompt }),
      /implement-prompt\.md: argument EMPTY_ARG is not passed/,
    );
  });

  it("fails and names the prompt when an argument value is empty", async () => {
    assert.throws(
      () =>
        checkPrompt(promptPath("merge"), {
          BRANCHES: "",
          ISSUES: "x",
        }),
      /merge-prompt\.md: argument BRANCHES is empty/,
    );
  });

  it("fails instead of skipping when a gate step throws", async () => {
    const throwing = {
      name: "boom",
      check: () => {
        throw new Error("kaput");
      },
    };
    await assert.rejects(
      smoke({ gates: [...gates, throwing] }),
      /stage gates broke.*boom.*gate threw: kaput/s,
    );
  });
});
