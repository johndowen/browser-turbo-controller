import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { outcomeTextProblems } from "./outcomeRules.mjs";

describe("outcomeTextProblems", () => {
  it("fails a phrase match on error text for a usage limit", () => {
    assert.equal(
      outcomeTextProblems(
        ".sandcastle/main.ts",
        "if (/usage limit|rate limit/i.test(String(error))) stop();",
      ).length,
      1,
    );
  });
  it("fails the supervisor searching the loop's output", () => {
    assert.equal(
      outcomeTextProblems(
        "factory/.sandcastle/supervisor.ts",
        "if (tail.includes(x)) {}",
      ).length,
      1,
    );
  });
  it("passes a switch on the typed outcome and other files", () => {
    assert.deepEqual(
      outcomeTextProblems(
        "factory/.sandcastle/supervisor.ts",
        "switch (outcome.kind) {}",
      ),
      [],
    );
    assert.deepEqual(outcomeTextProblems("a.ts", "tail.includes(x)"), []);
  });
});
