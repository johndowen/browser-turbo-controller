import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { testFactoryFiles } from "./testFactoryFiles.mjs";

const read = (p) =>
  readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("1255-S1 one helper fakes a signed-in account", () => {
  const helpers = read("e2e/helpers.ts");
  const fake = read("e2e/fakeAccount.ts");
  const m = helpers.match(/export async function (fakeAccount)\b[\s\S]*?\n}\n/);
  it("1255-S1 helpers export a fake account helper answering every route", () => {
    assert.ok(m, "no helper");
    assert.match(m[0], /answerAccount\(/);
    for (const route of [
      "/api/me",
      "/api/fitness",
      "/api/records-settings",
      "/api/records-workouts",
      "/api/records-plans",
      "/api/records-rides",
      "/api/calendar",
      "/api/account",
      "/api/coach-debrief",
      "/api/handshake",
    ])
      assert.ok(fake.includes(`"${route}"`), route);
  });
  it("1255-S1 the fake account takes settings and Fitness days options", () => {
    assert.match(
      helpers,
      /export interface FakeAccountOptions extends AccountStart/,
    );
    assert.match(fake, /settings\?:/);
    assert.match(fake, /days\?:/);
    assert.match(fake, /userId/);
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

describe("2087-S4 the fake account is the only copy of the account's answers", () => {
  it("2087-S4 global set-up and helpers hold no route of their own", () => {
    const setup = read("e2e/global-setup.ts");
    assert.ok(!setup.includes(".route("));
    const at = setup.indexOf("fakeAccount(page");
    assert.ok(at >= 0 && at < setup.indexOf("completeSetup("));
    assert.ok(!read("e2e/helpers.ts").includes("route.fulfill("));
    const holders = readdirSync(new URL("../../e2e/", import.meta.url))
      .filter((f) => f.endsWith(".ts"))
      .filter((f) => read(`e2e/${f}`).includes('userId: "fake-user"'));
    assert.deepEqual(holders, ["fakeAccount.ts"]);
  });
});
