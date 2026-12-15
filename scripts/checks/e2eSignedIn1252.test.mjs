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

describe("1252-S1 global setup writes fake-auth with an email", () => {
  it("1252-S1 fake-auth is written before set-up and the saved state", () => {
    const m = setup.match(/["']fake-auth["']/);
    assert.ok(m, "no fake-auth write");
    assert.ok(setup.includes("email"), "no email in the value");
    assert.match(setup, /JSON\.stringify\(\s*\{\s*email:\s*"[^"]+"/);
    assert.ok(m.index < firstGoto(), "fake-auth after first load");
    assert.ok(m.index < save(), "fake-auth after saved state");
  });
});

describe("1252-S2 global setup stubs the API routes", () => {
  it("1252-S2 stubs /api/me and /api/records- before the first load", () => {
    const me = setup.search(/route\(\s*["']\*\*\/api\/me["']/);
    const rec = setup.search(/route\(\s*["']\*\*\/api\/records-/);
    assert.ok(me >= 0, "no /api/me stub");
    assert.ok(rec >= 0, "no records stub");
    assert.ok(setup.includes('userId: "fake-user"'));
    assert.match(setup, /plans:\s*\[\]/);
    assert.match(setup, /settings:\s*\[\]/);
    assert.match(setup, /rides:\s*\[\]/);
    assert.ok(me < firstGoto() && rec < firstGoto());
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
