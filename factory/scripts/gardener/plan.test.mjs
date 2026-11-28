import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { renderProjectPrompt } from "../../.sandcastle/promptSlots.ts";
import { fixtureFile } from "../factory/tree-test.mjs";
import {
  checkViolations,
  deadCodeViolations,
  filedPerRunLimit,
  humanLimit,
  planTickets,
  summary,
} from "./plan.mjs";

const agent = (title) => ({ title, body: "", labels: ["ready-for-agent"] });
const human = (title) => ({ ...agent(title), needsHuman: true });

test("check output lines become one violation each, deduplicated", () => {
  const found = checkViolations(
    "check: a broke\nnoise\ncheck: a broke\ncheck: b\n",
  );
  assert.deepEqual(
    found.map((v) => v.title),
    ["Repo check: a broke", "Repo check: b"],
  );
  assert.ok(found[0].labels.includes("ready-for-agent"));
});

test("dead-code findings become one grouped ticket with the dead-code label", () => {
  const found = deadCodeViolations([
    { kind: "unused file", file: "a.ts", name: undefined },
    { kind: "unused export", file: "b.ts", name: "foo" },
  ]);
  assert.equal(found.length, 1);
  assert.ok(found[0].labels.includes("dead-code"));
  assert.match(found[0].body, /unused file a\.ts/);
  assert.match(found[0].body, /unused export foo in b\.ts/);
  assert.deepEqual(deadCodeViolations([]), []);
});

test("a violation with an open ticket gets no second one", () => {
  const plan = planTickets([agent("x"), agent("y")], ["x"], 0);
  assert.deepEqual(
    plan.create.map((v) => v.title),
    ["y"],
  );
  assert.equal(planTickets([agent("x")], ["x"], 0).create.length, 0);
});

test("the same violation twice in one run opens one ticket", () => {
  assert.equal(planTickets([agent("x"), agent("x")], [], 0).create.length, 1);
});

test("no ready-for-human ticket is created while the limit is reached", () => {
  const full = planTickets([human("h")], [], humanLimit);
  assert.equal(full.create.length, 0);
  assert.equal(full.held.length, 1);
  const room = planTickets([human("h1"), human("h2")], [], humanLimit - 1);
  assert.equal(room.create.length, 1);
  assert.ok(room.create[0].labels.includes("ready-for-human"));
  assert.equal(room.held.length, 1);
});

test("fourteen open human tickets leave room for one more; fifteen do not", () => {
  assert.equal(humanLimit, 15);
  assert.equal(planTickets([human("h")], [], 14).create.length, 1);
  assert.equal(planTickets([human("h")], [], 15).create.length, 0);
});

test("the fixture project config states the same human ticket limit as humanLimit", () => {
  const settings = JSON.parse(
    readFileSync(fixtureFile("factory.settings.json"), "utf8"),
  );
  assert.equal(settings.project.humanLimit, humanLimit);
});

test("a run with no violations says so", () => {
  const plan = planTickets([], [], 0);
  assert.match(summary([], plan), /No violations found; nothing opened/);
});

test("CLAUDE.md states the same human ticket limit as humanLimit", () => {
  const doc = readFileSync(
    new URL("../../../CLAUDE.md", import.meta.url),
    "utf8",
  );
  const stated = doc.match(/at most (\d+) open `ready-for-human`/);
  assert.ok(stated, "CLAUDE.md must state the human ticket limit");
  assert.equal(Number(stated[1]), humanLimit);
});

test("the merge and review prompts state the same human ticket limit as humanLimit", () => {
  for (const name of ["merge", "review"]) {
    const doc = renderProjectPrompt(name);
    const stated = [
      ...doc.matchAll(/(?:fewer than|at) (\d+)(?: open| or more)/gi),
    ];
    assert.ok(stated.length > 0, `${name} must state the human ticket limit`);
    for (const match of stated)
      assert.equal(Number(match[1]), humanLimit, name);
  }
});

test("a run files at most the fixed number of tickets and says how many it left unfiled", () => {
  const many = Array.from({ length: filedPerRunLimit + 3 }, (_, i) =>
    agent(`t${i}`),
  );
  const plan = planTickets(many, [], 0);
  assert.equal(plan.create.length, filedPerRunLimit);
  assert.equal(plan.unfiled.length, 3);
  assert.match(summary(many, plan), /3 finding\(s\) left unfiled/);
});

test("gardener tickets arrive without a branch group", () => {
  const filed = [
    ...checkViolations("check: a broke\n"),
    ...deadCodeViolations([{ kind: "unused file", file: "a.ts" }]),
  ];
  for (const v of filed) {
    assert.ok(!v.labels.some((l) => l.startsWith("branch:")), v.title);
  }
});
