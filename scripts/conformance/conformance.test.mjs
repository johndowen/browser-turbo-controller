import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { conformance, matrixProblems, specEntries } from "./conformance.mjs";

const spec = `## User Stories

1. As the owner, I want a.
2. As the owner, I want b.

## Implementation Decisions

- **Layering, not forking.** text.

## Testing Decisions
`;
const files = { "t.test.mjs": 'it("proves it")' };
const check = (entries, text = spec) =>
  matrixProblems({
    spec: text,
    matrix: { entries },
    read: (p) => files[p],
    exists: (p) => p in files,
  });
const full = [
  { id: "story-1", test: "t.test.mjs :: proves it" },
  { id: "story-2", reason: "a human decision" },
  { id: "decision-layering-not-forking", gap: "needs a test" },
];

describe("the conformance matrix", () => {
  it("skips tests of the factory's own source in a project that has no factory folder", () => {
    const entries = [
      { id: "story-1", test: "factory/a.test.ts :: proves it" },
      ...full.slice(1),
    ];
    const run = (hasFactory) =>
      matrixProblems({
        spec,
        matrix: { entries },
        read: (p) => files[p],
        exists: (p) => p in files,
        hasFactory,
      });
    assert.match(run(true)[0], /factory\/a.test.ts does not exist/);
    assert.deepEqual(run(false), []);
  });
  it("reads every story and decision from the spec", () => {
    assert.deepEqual(specEntries(spec), {
      stories: ["story-1", "story-2"],
      decisions: ["decision-layering-not-forking"],
    });
  });
  it("passes when every entry has a test, a reason or a named gap", () => {
    assert.deepEqual(check(full), []);
  });
  it("fails an entry with neither a test nor a reason", () => {
    const bad = [{ id: "story-1" }, ...full.slice(1)];
    assert.match(check(bad)[0], /story-1: needs exactly one/);
  });
  it("fails an entry naming a test that does not exist", () => {
    const missing = { id: "story-1", test: "t.test.mjs :: nothing like it" };
    assert.match(check([missing, ...full.slice(1)])[0], /no test named/);
    const nofile = { id: "story-1", test: "gone.test.mjs :: proves it" };
    assert.match(check([nofile, ...full.slice(1)])[0], /does not exist/);
  });
  it("fails when the spec gains a story or a decision the matrix lacks", () => {
    const more = spec.replace(
      "\n## Implementation",
      "3. As the owner, I want c.\n\n## Implementation",
    );
    assert.deepEqual(check(full, more), [
      "story-3: in the spec, not in the matrix",
    ]);
    const decided = more.replace(
      "\n## Testing",
      "- **Releases.** x.\n\n## Testing",
    );
    assert.ok(
      check(full, decided).includes(
        "decision-releases: in the spec, not in the matrix",
      ),
    );
  });
  it("fails an entry the spec no longer has", () => {
    const extra = [...full, { id: "story-9", reason: "x" }];
    assert.deepEqual(check(extra), ["story-9: in the matrix, not in the spec"]);
  });
  it("holds for the real spec and matrix, with every named test present", () => {
    assert.deepEqual(conformance().problems, []);
  });
});
