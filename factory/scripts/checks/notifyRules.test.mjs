import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ownerNotifyProblems } from "./notifyRules.mjs";

const ship = (tail) =>
  `const notify = (m) => {\n  run("notify.ts", m);\n};\n\n\n\n\n\n${tail}`;

describe("ownerNotifyProblems", () => {
  it("fails a ship stop path that skips notify", () => {
    assert.equal(
      ownerNotifyProblems(
        "factory/scripts/factory/ship.mjs",
        ship("return { ok: false, error: a };"),
      ).length,
      1,
    );
  });
  it("accepts a stop path that notifies", () => {
    assert.deepEqual(
      ownerNotifyProblems(
        "factory/scripts/factory/ship.mjs",
        ship('notify("red");\nreturn { ok: false, error: a };'),
      ),
      [],
    );
  });
  it("fails a notify that bypasses the one function", () => {
    assert.equal(
      ownerNotifyProblems(
        "factory/scripts/factory/ship.mjs",
        "const notify = (m) => {\n osascript\n};\n",
      ).length,
      1,
    );
  });
  it("fails a supervisor that never notifies", () => {
    assert.equal(
      ownerNotifyProblems("factory/.sandcastle/supervise.ts", "process.exit(1)")
        .length,
      1,
    );
  });
});
