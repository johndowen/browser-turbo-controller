import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gateTextProblems } from "../../node_modules/@johndowen/software-factory/factory/scripts/checks/gateRules.mjs";

describe("gateTextProblems", () => {
  it("fails a gate that matches a phrase in text", () => {
    assert.equal(
      gateTextProblems(
        "factory/.sandcastle/gates.ts",
        "if (/new Rider/i.test(c)) {}",
      ).length,
      1,
    );
  });
  it("fails a gate input carrying free text", () => {
    assert.equal(
      gateTextProblems(
        "factory/.sandcastle/gates.ts",
        "type GateInput = {\n  issueId: string;\n  traceComment: string;\n};",
      ).length,
      1,
    );
  });
  it("accepts a gate that reads run facts", () => {
    assert.deepEqual(
      gateTextProblems(
        "factory/.sandcastle/gates.ts",
        "type GateInput = {\n  issueId: string;\n};\nredRuns.filter((r) => r.failed)",
      ),
      [],
    );
  });
  it("ignores other files", () => {
    assert.deepEqual(gateTextProblems("a.ts", "x.test(y)"), []);
  });
});
