import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  newAdrProblems,
  proseRuleProblems,
  readyAssigneeProblems,
} from "./factoryRules.mjs";

describe("readyAssigneeProblems", () => {
  it("fails a prompt that files a ticket without an assignee", () => {
    const found = readyAssigneeProblems(
      "p.md",
      "ok `gh issue create --label ready-for-agent --assignee @me`\nbad `gh issue create --label ready-for-agent --title x`",
    );
    assert.equal(found.length, 1);
    assert.match(found[0], /p\.md:2/);
  });
  it("fails a ready-for-agent edit with no assignee", () => {
    assert.equal(
      readyAssigneeProblems(
        "p.md",
        "`gh issue edit 3 --add-label ready-for-agent`",
      ).length,
      1,
    );
  });
  it("allows removing the label", () => {
    assert.deepEqual(
      readyAssigneeProblems(
        "p.md",
        "`gh issue edit 3 --remove-label ready-for-agent`",
      ),
      [],
    );
  });
  it("fails a script that creates a ticket with no assignee", () => {
    assert.equal(
      readyAssigneeProblems("r.mjs", 'gh(["issue", "create"])').length,
      1,
    );
    assert.deepEqual(
      readyAssigneeProblems("r.mjs", 'gh(["issue", "create", "--assignee"])'),
      [],
    );
  });
});

describe("newAdrProblems", () => {
  it("reports an ADR missing from the baseline", () => {
    const found = newAdrProblems(["0001-a.md", "0002-b.md"], "0001-a.md\n");
    assert.equal(found.length, 1);
    assert.match(found[0], /0002-b\.md/);
  });
  it("passes when every ADR is in the baseline", () => {
    assert.deepEqual(newAdrProblems(["0001-a.md"], "0001-a.md\n"), []);
  });
});

describe("proseRuleProblems", () => {
  const ledger = JSON.stringify([
    { name: "Ask only when needed", kind: "prose" },
    { name: "Lint", kind: "mechanical" },
  ]);
  it("fails a prose entry absent from CLAUDE.md", () => {
    assert.equal(proseRuleProblems(ledger, "nothing").length, 1);
  });
  it("passes when CLAUDE.md names it", () => {
    assert.deepEqual(proseRuleProblems(ledger, "**Ask only when needed**"), []);
  });
});
