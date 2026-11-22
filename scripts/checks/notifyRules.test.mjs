import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ownerNotifyProblems } from "./notifyRules.mjs";

const ship = (tail) =>
  `notify() {\n  node notify.ts "$1"\n}\n\n\n\n\n\n${tail}`;

describe("ownerNotifyProblems", () => {
  it("fails a ship stop path that skips notify", () => {
    assert.equal(
      ownerNotifyProblems(
        "scripts/factory/ship.sh",
        ship("x || { echo a; exit 1; }"),
      ).length,
      1,
    );
  });
  it("accepts a stop path that notifies", () => {
    assert.deepEqual(
      ownerNotifyProblems(
        "scripts/factory/ship.sh",
        ship('x || { notify "red"; exit 1; }'),
      ),
      [],
    );
  });
  it("fails a notify that bypasses the one function", () => {
    assert.equal(
      ownerNotifyProblems(
        "scripts/factory/ship.sh",
        "notify() {\n osascript\n}\n",
      ).length,
      1,
    );
  });
  it("fails a supervisor that never notifies", () => {
    assert.equal(
      ownerNotifyProblems(".sandcastle/supervise.ts", "process.exit(1)").length,
      1,
    );
  });
});
