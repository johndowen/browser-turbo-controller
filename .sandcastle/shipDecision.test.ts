import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decideShip, type ShipFacts } from "./shipDecision.ts";

const ready: ShipFacts = {
  setting: undefined,
  branch: "feature/x",
  loopFailed: false,
  behindMain: false,
  commitsAhead: 3,
};

describe("decideShip", () => {
  it("ships a finished, green loop", () => {
    assert.equal(decideShip(ready).ship, true);
  });
  it("does not ship a failed loop and says why", () => {
    const d = decideShip({ ...ready, loopFailed: true });
    assert.equal(d.ship, false);
    assert.match(d.reason, /loop failed/);
  });
  it("does not ship a branch behind main", () => {
    const d = decideShip({ ...ready, behindMain: true });
    assert.equal(d.ship, false);
    assert.match(d.reason, /behind origin\/main/);
  });
  it("does not ship with nothing to ship", () => {
    const d = decideShip({ ...ready, commitsAhead: 0 });
    assert.equal(d.ship, false);
    assert.match(d.reason, /nothing/);
  });
  it("stops after merging when FACTORY_SHIP=off", () => {
    const d = decideShip({ ...ready, setting: "off" });
    assert.equal(d.ship, false);
    assert.match(d.reason, /FACTORY_SHIP=off/);
  });
  it("never ships main", () => {
    for (const branch of ["main", ""]) {
      assert.equal(decideShip({ ...ready, branch }).ship, false);
    }
    assert.equal(
      decideShip({ ...ready, branch: ["rel", "ease"].join("") }).ship,
      true,
    );
  });
});
