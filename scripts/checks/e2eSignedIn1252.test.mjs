import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { testFactoryFiles } from "./testFactoryFiles.mjs";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

const read = (p) =>
  readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const setup = read("e2e/global-setup.ts");
const firstGoto = () => {
  const i = setup.indexOf("page.goto");
  return i === -1 ? setup.indexOf("completeSetup(") : i;
};
const save = () => setup.indexOf("context.storageState(");

describe("1252-S1 global setup signs in through the fake account", () => {
  it("1252-S1 fakeAccount is called before the first load and the saved state", () => {
    const at = setup.indexOf("fakeAccount(page");
    assert.ok(at >= 0, "no fakeAccount call");
    assert.ok(at < firstGoto(), "fakeAccount after first load");
    assert.ok(at < save(), "fakeAccount after saved state");
    const helpers = read("e2e/helpers.ts");
    assert.ok(helpers.includes('"fake-auth"'));
    assert.match(helpers, /JSON\.stringify\(\s*\{\s*email:\s*"[^"]+"/);
  });
});

describe("1252-S2 the fake account answers the API", () => {
  it("1252-S2 the module holds the answers and global set-up has no route", () => {
    const fake = read("e2e/fakeAccount.ts");
    assert.ok(fake.includes('userId: "fake-user"'));
    assert.ok(fake.includes('"/api/me"'));
    assert.ok(fake.includes('"/api/records-'));
    assert.ok(!setup.includes(".route("));
    assert.ok(setup.indexOf("fakeAccount(page") < firstGoto());
  });
});

describe("1252-S3 test:factory lists this file", () => {
  it("1252-S3 package.json test:factory contains the test", () => {
    assert.ok(
      testFactoryFiles().includes("scripts/checks/e2eSignedIn1252.test.mjs"),
    );
  });
});

describe("1252-S4 playwright config and helpers keep the saved state", () => {
  it("1252-S4 config and helpers still name the setup state", () => {
    const cfg = read("playwright.config.ts");
    const h = read("e2e/helpers.ts");
    assert.match(cfg, /globalSetup:\s*"\.\/e2e\/global-setup\.ts"/);
    assert.match(cfg, /storageState:[\s\S]*e2e\/\.state\/setup-done/);
    assert.match(
      h,
      /export const SETUP_DONE_STATE[\s\S]*e2e\/\.state\/setup-done/,
    );
    assert.match(
      h,
      /export const FRESH_STATE = \{[\s\S]*origins: \[[\s\S]*name: "fake-auth"/,
    );
  });
});

describe("1252-S5 spec reading checks still pass", () => {
  it("1252-S5 open-workouts and reload rule tests pass", () => {
    const files = [
      "scripts/checks/e2eOpenWorkouts1231.test.mjs",
      "scripts/checks/reloadRule.test.mjs",
    ];
    const r = spawnSync(process.execPath, ["--test", ...files], {
      cwd: new URL("../../", import.meta.url),
      encoding: "utf8",
      timeout: WORLD_TEST_TIMEOUT_MS,
    });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });
});
