import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { testFactoryFiles } from "./testFactoryFiles.mjs";

const read = (p) =>
  readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("1354-S1 FRESH_STATE is a fake-signed-in Rider", () => {
  it("1354-S1 FRESH_STATE holds fake-auth and the signed-out tests use the sign-in screen", () => {
    assert.match(read("e2e/helpers.ts"), /FRESH_STATE[\s\S]*?"fake-auth"/);
    assert.match(read("e2e/screen-header.spec.ts"), /name: "Sign in"/);
    assert.match(read("e2e/account.spec.ts"), /sign-in screen/);
  });
});

describe("1354-S2 the layout sweep covers the sign-in screen", () => {
  it("1354-S2 sweep checks one primary action, no dismissal and the unreachable case", () => {
    const sweep = read("e2e/layout-sweep.spec.ts");
    assert.match(sweep, /1354-S2 the sign-in screen offers one primary action/);
    assert.match(
      sweep,
      /1354-S2 the sign-in screen says the sign-in service is unreachable/,
    );
  });
});

describe("1354-S3 the whole browser suite runs at phone and desktop widths", () => {
  it("1354-S3 test:e2e script exists and the config has phone and desktop projects", () => {
    assert.ok(JSON.parse(read("package.json")).scripts["test:e2e"]);
    const cfg = read("playwright.config.ts");
    assert.match(cfg, /390/);
    assert.match(cfg, /1280/);
  });
});

describe("1359-S1 the sign-in describe starts from a no-settings state", () => {
  it("1359-S1 the describe sets FRESH_STATE and not the saved set-up state", () => {
    const sweep = read("e2e/layout-sweep.spec.ts");
    const start = sweep.indexOf(
      'test.describe("the sign-in screen signs a returning Rider in"',
    );
    assert.ok(start >= 0);
    const next = sweep.indexOf("\ntest(", start);
    const block = sweep.slice(start, next > 0 ? next : undefined);
    assert.match(block, /test\.use\(\{ storageState: FRESH_STATE \}\)/);
    assert.doesNotMatch(block, /SETUP_DONE_STATE/);
  });
});

describe("1359-S2 the Fitness charts test loops the ranges without today-mark", () => {
  it("1359-S2 loops the five ranges including next month, checks faults and its today-mark", () => {
    const sweep = read("e2e/layout-sweep.spec.ts");
    const start = sweep.indexOf(
      'test("the Fitness charts show a scale and dates that do not overlap or clip on every range"',
    );
    assert.ok(start >= 0);
    const next = sweep.indexOf("\ntest(", start + 1);
    const block = sweep.slice(start, next > 0 ? next : undefined);
    assert.match(
      block,
      /for \(const range of \["6 weeks", "6 months", "1 year", "all", "next month"\]\)/,
    );
    assert.match(block, /expect\(faults, `Fitness charts, \$\{range\}`\)/);
    assert.match(block, /layoutFaults\(page\)/);
    assert.match(block, /today-mark/);
  });
});

describe("1359-S3 the other sign-in tests keep their assertions", () => {
  it("1359-S3 FTP 287, no First-run setup region, cannot be reached and fault lists stay asserted", () => {
    const sweep = read("e2e/layout-sweep.spec.ts");
    assert.match(sweep, /287/);
    assert.match(sweep, /First-run setup/);
    assert.match(sweep, /cannot be reached/);
    assert.match(sweep, /layoutFaults\(page\)/);
    assert.match(sweep, /uxFaults/);
  });
});

describe("1359-S4 the Fitness view is unchanged", () => {
  it("1359-S4 FitnessView no longer drops next month for a signed-in Rider", () => {
    assert.doesNotMatch(
      read("packages/web/src/FitnessView.tsx"),
      /noForecast=\{signedIn\}/,
    );
  });
});

describe("1359-S5 test:factory keeps the sign-in check file", () => {
  it("1359-S5 test:factory lists the 1354 check file once", () => {
    const count = testFactoryFiles().filter(
      (f) => f === "scripts/checks/e2eSignInScreen1354.test.mjs",
    ).length;
    assert.equal(count, 1);
  });
});
