import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (p) =>
  readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("1388-S1 the Workout delete browser test answers the account delete", () => {
  it("1388-S1 the fake account answers records-workouts DELETE with ok", () => {
    const spec = read("e2e/workouts.spec.ts");
    const start = spec.indexOf('test("delete confirmation can be cancelled');
    assert.ok(start >= 0, "delete confirmation test not found");
    const rest = spec.slice(start);
    const end = rest.indexOf("\ntest(", 1);
    const body = end < 0 ? rest : rest.slice(0, end);
    assert.ok(body.includes("fakeAccount(page)"));
    assert.ok(
      body.indexOf("fakeAccount(page)") < body.indexOf("completeSetup"),
      "fake account must be installed before setup",
    );
    const fake = read("e2e/fakeAccount.ts");
    assert.match(fake, /"DELETE"/);
    assert.match(fake, /ok: true/);
  });
});
