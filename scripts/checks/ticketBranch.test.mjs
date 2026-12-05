import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const settings = JSON.parse(readFileSync("factory.settings.json", "utf8"));

describe("940-S1 one ticket per branch", () => {
  it("940-S1 tickets.branch is per-ticket in factory.settings.json", () => {
    assert.equal(settings.tickets?.branch, "per-ticket");
  });
});
