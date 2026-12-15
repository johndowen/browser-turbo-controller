import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { testFactoryFiles } from "./testFactoryFiles.mjs";

const read = (p) =>
  readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("1255-S1 one helper fakes a signed-in account", () => {
  const helpers = read("e2e/helpers.ts");
  const m = helpers.match(/export async function (fakeAccount)\b[\s\S]*?\n}\n/);
  it("1255-S1 helpers export a fake account helper answering every route", () => {
    assert.ok(m, "no exported fakeAccount helper in e2e/helpers.ts");
    for (const r of [
      "api/me",
      "api/fitness",
      "api/records-settings",
      "api/records-workouts",
      "api/records-plans",
      "api/records-rides",
    ])
      assert.ok(m[0].includes(r), `helper does not answer ${r}`);
  });
  it("1255-S1 the helper takes settings and Fitness days options", () => {
    assert.ok(m, "no helper");
    assert.match(m[0], /settings/);
    assert.match(m[0], /days/);
    assert.match(m[0], /userId/);
  });
  it("1255-S1 global setup uses the helper", () => {
    const s = read("e2e/global-setup.ts");
    assert.match(s, /fakeAccount\(\s*page/);
  });
  it("1255-S1 package.json test:factory lists this file", () => {
    assert.ok(
      testFactoryFiles().includes("scripts/checks/e2eFakeAccount1255.test.mjs"),
    );
  });
});
