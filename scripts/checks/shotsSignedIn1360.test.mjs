import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const dir = new URL("../shots/scenarios/", import.meta.url);

describe("1360-S1 no shot asks for a control a signed-in Rider is not offered", () => {
  it("1360-S1 fitness-next-month is gone and no scenario clicks next month", () => {
    assert.equal(existsSync(new URL("fitness-next-month.json", dir)), false);
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".json"))) {
      const text = readFileSync(new URL(f, dir), "utf8");
      assert.doesNotMatch(text, /"click":\s*"next month"/, f);
    }
  });
});
