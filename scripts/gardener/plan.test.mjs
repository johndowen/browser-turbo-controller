import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkViolations,
  deadCodeViolations,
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

test("dead-code findings keep the dead-code label", () => {
  const [v] = deadCodeViolations([
    { kind: "unused file", file: "a.ts", name: undefined },
  ]);
  assert.equal(v.title, "Dead code: unused file a.ts");
  assert.ok(v.labels.includes("dead-code"));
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

test("no ready-for-human ticket is created while 5 are open", () => {
  const full = planTickets([human("h")], [], 5);
  assert.equal(full.create.length, 0);
  assert.equal(full.held.length, 1);
  const room = planTickets([human("h1"), human("h2")], [], 4);
  assert.equal(room.create.length, 1);
  assert.ok(room.create[0].labels.includes("ready-for-human"));
  assert.equal(room.held.length, 1);
});

test("a run with no violations says so", () => {
  const plan = planTickets([], [], 0);
  assert.match(summary([], plan), /No violations found; nothing opened/);
});
