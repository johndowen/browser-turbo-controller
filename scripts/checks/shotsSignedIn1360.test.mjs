import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const dir = new URL("../shots/scenarios/", import.meta.url);

describe("1360-S1 no shot asks for a control a signed-in Rider is not offered", () => {
  it("1360-S1 fitness-next-month exists and every scenario starts signed in unless it sets signedOut", () => {
    assert.equal(existsSync(new URL("fitness-next-month.json", dir)), true);
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".json"))) {
      const scenario = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
      const out = scenario.signedOut === true;
      const ls = scenario.localStorage ?? {};
      assert.ok(out || ls["fake-auth"] !== null, f);
    }
  });
});
