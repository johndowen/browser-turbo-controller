import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { groupingProblems, groupingRefusal, startable } from "./grouping.ts";
import {
  DEFAULT_FILTER,
  parseFilter,
  selectReady,
  type Ticket,
} from "./readyFilter.ts";

const t = (
  number: number,
  labels: string[],
  over: Partial<Ticket> = {},
): Ticket => ({
  number,
  title: `Ticket ${number}`,
  assignees: ["ann"],
  labels: ["ready-for-agent", ...labels],
  openBlockers: 0,
  ...over,
});
const here = "feature/rides";
const all = [
  t(1, [`branch:${here}`]),
  t(2, ["branch:feature/other"]),
  t(3, []),
  t(4, ["gardener", "dead-code"]),
  t(5, [`branch:${here}`, "branch:feature/other"]),
];
const parsed = parseFilter(DEFAULT_FILTER);
if ("error" in parsed) throw new Error(parsed.error);

describe("which ticket a factory starts", () => {
  const { picked } = selectReady(all, parsed.terms, "ann");
  const { start, held } = startable(picked, here);

  it("starts only the ticket grouped to its branch", () => {
    assert.deepEqual(
      start.map((x) => x.number),
      [1],
    );
  });

  it("lists grouped-elsewhere, ungrouped, automated and split tickets as held with a reason", () => {
    assert.deepEqual(
      held.map((h) => h.ticket.number),
      [2, 3, 4, 5],
    );
    assert.match(held[0]?.reason ?? "", /grouped to feature\/other/);
    assert.match(held[1]?.reason ?? "", /not grouped/);
    assert.match(held[3]?.reason ?? "", /more than one branch/);
  });

  it("does not start a gardener-style ticket", () => {
    assert.ok(!start.some((x) => x.labels.includes("gardener")));
  });
});

describe("preflight grouping", () => {
  it("refuses a branch with no grouped tickets", () => {
    assert.match(
      groupingProblems(here, [all[2] as Ticket], "ann")[0] ?? "",
      /No ready-for-agent ticket/,
    );
  });

  it("refuses a ticket grouped here and elsewhere", () => {
    const problems = groupingProblems(here, all, "ann");
    assert.equal(problems.length, 1);
    assert.match(problems[0] ?? "", /#5 .*at most one branch/);
  });

  it("passes with one grouped ticket", () => {
    assert.deepEqual(groupingProblems(here, [all[0] as Ticket], "ann"), []);
  });

  it("ignores branches that are not feature or security branches", () => {
    assert.deepEqual(groupingProblems("sandcastle/x", [], "ann"), []);
  });
});

describe("grouping a branch", () => {
  it("refuses a branch that is not a feature branch off main", () => {
    assert.match(groupingRefusal("main") ?? "", /not a feature branch/);
    assert.match(
      groupingRefusal("sandcastle/issue-1") ?? "",
      /not a feature branch/,
    );
  });

  it("accepts feature and security branches", () => {
    assert.equal(groupingRefusal("feature/rides"), null);
    assert.equal(groupingRefusal("security/tokens"), null);
  });
});
