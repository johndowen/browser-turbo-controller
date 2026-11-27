import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  adrFolderProblems,
  adrMentionProblems,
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

describe("adrFolderProblems", () => {
  it("reports a file in the ADR folder", () => {
    const found = adrFolderProblems(["README.md", "notes/adr/0001-a.md"]);
    assert.equal(found.length, 1);
    assert.match(found[0], /notes\/adr\/0001-a\.md/);
  });
  it("passes when no ADR file exists", () => {
    assert.deepEqual(adrFolderProblems(["notes/glossary.md"]), []);
  });
});

describe("adrMentionProblems", () => {
  it("flags an ADR number and an ADR path", () => {
    assert.equal(adrMentionProblems("a.md", "see ADR 0007").length, 1);
    assert.equal(
      adrMentionProblems("a.md", "x\nnotes/adr/0001-a.md").length,
      1,
    );
  });
  it("passes text without an ADR pointer", () => {
    assert.deepEqual(adrMentionProblems("a.md", "a decision in a check"), []);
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
