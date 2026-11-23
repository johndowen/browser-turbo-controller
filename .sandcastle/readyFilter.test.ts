import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_FILTER,
  laneProblem,
  mergedTicketNumbers,
  parseFilter,
  selectReady,
  type Ticket,
} from "./readyFilter.ts";

const t = (number: number, over: Partial<Ticket> = {}): Ticket => ({
  number,
  title: `Ticket ${number}`,
  assignees: [],
  labels: ["ready-for-agent"],
  openBlockers: 0,
  ...over,
});
const terms = (text: string) => {
  const parsed = parseFilter(text);
  if ("error" in parsed) throw new Error(parsed.error);
  return parsed.terms;
};
const tickets = [
  t(1, { assignees: ["ann"] }),
  t(2, { assignees: ["bob"] }),
  t(3, { labels: ["ready-for-agent", "bug", "P1"] }),
  t(4, { assignees: ["ann"], labels: ["ready-for-agent", "bug", "P1"] }),
  t(5, { assignees: ["ann"], openBlockers: 1 }),
  t(6, { assignees: ["ann"], title: "Spec: something" }),
];
const numbers = (list: Ticket[]) => list.map((x) => x.number);
const developer = terms(DEFAULT_FILTER);

describe("security lane", () => {
  const security = t(20, {
    assignees: ["ann"],
    labels: ["ready-for-agent", "security"],
  });
  const picked = (filter: string) =>
    selectReady(
      [tickets[0] as Ticket, security],
      terms(filter),
      "ann",
    ).picked.map((x) => x.number);

  it("never lists a security ticket with the default filter", () => {
    assert.deepEqual(picked(DEFAULT_FILTER), [1]);
  });

  it("lists only security tickets with the security filter", () => {
    assert.deepEqual(picked("assignee:@me label:security"), [20]);
  });

  it("refuses a filter that could match security tickets on a feature branch", () => {
    assert.match(
      laneProblem("feature/x", "assignee:@me") ?? "",
      /^The filter.*-label:security/,
    );
    assert.match(
      laneProblem("feature/x", "assignee:@me label:security") ?? "",
      /feature branch/,
    );
    assert.equal(laneProblem("feature/x", DEFAULT_FILTER), null);
  });

  it("refuses a filter that could match other tickets on a security branch", () => {
    assert.match(
      laneProblem("security/deps", DEFAULT_FILTER) ?? "",
      /label:security/,
    );
    assert.match(
      laneProblem("security/deps", "assignee:@me") ?? "",
      /security branch/,
    );
    assert.equal(
      laneProblem("security/deps", "assignee:@me label:security"),
      null,
    );
  });

  it("leaves other branches alone", () => {
    assert.equal(laneProblem("sandcastle/issue-1", "assignee:@me"), null);
  });
});
const bugAgent = terms("label:bug label:P1 no:assignee");

describe("selectReady", () => {
  it("gives a developer only their own tickets", () => {
    const { picked, skipped } = selectReady(tickets, developer, "ann");
    assert.deepEqual(numbers(picked), [1, 4]);
    assert.deepEqual(
      skipped.map((s) => [s.ticket.number, s.reason]),
      [
        [2, "assigned to bob"],
        [3, "no assignee"],
      ],
    );
  });

  it("gives a bug agent only unassigned bugs", () => {
    const { picked, skipped } = selectReady(tickets, bugAgent, "ann");
    assert.deepEqual(numbers(picked), [3]);
    assert.match(
      skipped.find((s) => s.ticket.number === 4)?.reason ?? "",
      /assigned to ann/,
    );
  });

  it("never matches one ticket in two factories when agent filters use no:assignee", () => {
    for (const ticket of tickets) {
      const hits = [developer, bugAgent].filter(
        (f) => selectReady([ticket], f, "ann").picked.length === 1,
      );
      assert.ok(hits.length <= 1, `#${ticket.number}`);
    }
  });

  it("a ticket without no:assignee can match two filters", () => {
    const loose = terms("label:bug");
    const both = [developer, loose].filter(
      (f) => selectReady([tickets[3] as Ticket], f, "ann").picked.length === 1,
    );
    assert.equal(both.length, 2);
  });

  it("skips blocked and Spec tickets whatever the filter", () => {
    const { picked, skipped } = selectReady(tickets, terms("has:label"), "ann");
    assert.deepEqual(numbers(picked), [1, 2, 3, 4]);
    assert.equal(skipped.length, 0);
  });

  it("supports negation and is case-insensitive", () => {
    const { picked } = selectReady(
      tickets,
      terms("-assignee:ANN label:ready-for-agent"),
      "ann",
    );
    assert.deepEqual(numbers(picked), [2, 3]);
  });
});

describe("parseFilter", () => {
  it("rejects invalid filters", () => {
    for (const bad of [
      "",
      "   ",
      "ann",
      "milestone:x",
      "no:milestone",
      "assignee:",
      "-no:assignee",
    ]) {
      assert.ok("error" in parseFilter(bad), JSON.stringify(bad));
    }
  });
});

describe("lane problems point at no decision record", () => {
  it("never mention an ADR", () => {
    assert.doesNotMatch(laneProblem("feature/x", "assignee:@me") ?? "", /ADR/);
    assert.doesNotMatch(
      laneProblem("security/deps", DEFAULT_FILTER) ?? "",
      /ADR/,
    );
  });
});

describe("a ticket whose work is already merged (#346 in the Sentry run)", () => {
  const log = [
    "RALPH: Production error reporting to Sentry with privacy rules (#346, spec #343)",
    "Merge branch 'sandcastle/issue-239' into sandcastle/merger/x",
    "RALPH: Something else (#400)",
    "Fix IP pattern in no-IP scrubbing test",
  ];

  it("reads ticket numbers from RALPH commits and merged issue branches", () => {
    assert.deepEqual([...mergedTicketNumbers(log)].sort(), [239, 346, 400]);
  });

  it("is never picked, even while labelled ready-for-agent and open", () => {
    const merged = mergedTicketNumbers(log);
    const { picked, skipped } = selectReady(
      [t(346, { assignees: ["ann"] }), t(347, { assignees: ["ann"] })],
      developer,
      "ann",
      merged,
    );
    assert.deepEqual(numbers(picked), [347]);
    assert.equal(skipped[0]?.ticket.number, 346);
    assert.match(skipped[0]?.reason ?? "", /already merged/);
  });
});
