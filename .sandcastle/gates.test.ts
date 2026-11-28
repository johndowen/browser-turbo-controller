import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatVerdict,
  type Gate,
  gates,
  redBeforeGreenGate,
  runGates,
} from "../node_modules/@johndowen/software-factory/factory/.sandcastle/gates.ts";

describe("red-before-green gate", () => {
  it("fails a test that passes without the change, naming the file and counts", () => {
    const v = redBeforeGreenGate.check({
      issueId: "1",
      redRuns: [
        { file: "a.test.ts", failedWithoutChange: true },
        { file: "b.test.ts", failedWithoutChange: false },
      ],
    });
    assert.equal(v.pass, false);
    assert.match(v.reason, /checked 2 changed test file\(s\)/);
    assert.match(v.reason, /1 passed there but must fail: b\.test\.ts/);
  });
  it("passes when every test fails without the change", () => {
    const v = redBeforeGreenGate.check({
      issueId: "1",
      redRuns: [{ file: "a.test.ts", failedWithoutChange: true }],
    });
    assert.equal(v.pass, true);
    assert.match(v.reason, /checked 1 changed test file\(s\)/);
  });
  it("passes with no changed test files", () => {
    assert.equal(redBeforeGreenGate.check({ issueId: "1" }).pass, true);
  });
});

describe("registered gates decide from running things only", () => {
  it("lists only red-before-green", () => {
    assert.deepEqual(
      gates.map((g) => g.name),
      ["red-before-green"],
    );
  });
  it("gives the same verdict whatever wording sits in ticket or comment text", () => {
    const facts = { issueId: "1", redRuns: [] };
    const worded = {
      ...facts,
      reviewComment: "Screens seen: not rendered",
      traceComment: "Traceability: nothing",
      ticketBody: "## Acceptance criteria\n- [ ] anything",
    };
    assert.deepEqual(runGates(facts), runGates(worded));
  });
  it("cannot be passed by copying text into a field", () => {
    const copied = {
      issueId: "1",
      redRuns: [{ file: "x.test.ts", failedWithoutChange: false }],
      traceComment: "- criterion | test: criterion",
    };
    assert.equal(runGates(copied)[0]?.pass, false);
  });
});

describe("runGates", () => {
  it("runs a further registered gate without any change to the loop", () => {
    const extra: Gate = {
      name: "extra",
      check: () => ({ pass: false, reason: "found 3, wanted 4" }),
    };
    const verdicts = runGates({ issueId: "1" }, [redBeforeGreenGate, extra]);
    assert.deepEqual(
      verdicts.map((v) => v.gate),
      ["red-before-green", "extra"],
    );
  });
  it("formats a verdict with its reason", () => {
    assert.equal(
      formatVerdict("9", { gate: "g", pass: false, reason: "found 3" }),
      "verdict #9 g FAIL: found 3",
    );
  });
});
