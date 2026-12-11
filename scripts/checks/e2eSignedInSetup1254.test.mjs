import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (p) =>
  readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const helpers = read("e2e/helpers.ts");
const start = helpers.indexOf("export async function completeSetup(");
const body = helpers.slice(start, helpers.indexOf("\n}\n", start));

describe("1254-S1 completeSetup handles a signed-in start", () => {
  it("1254-S1 clicks 'Set me up' only when that button is showing", () => {
    assert.ok(start >= 0, "no completeSetup");
    const region = body.indexOf("First-run setup");
    assert.ok(region >= 0, "no First-run setup region");
    const click = body.search(/setMeUp\.click\(|Set me up[^;]*\.click\(/);
    assert.ok(click >= 0, "no Set me up click");
    assert.ok(region < click, "region not named before the click");
    assert.match(
      body.slice(0, click),
      /if\s*\([^)]*isVisible\([^)]*\)\s*\)\s*\{\s*(await\s+)?$/,
      "Set me up click is unconditional",
    );
    assert.ok(
      body.indexOf("toBeVisible", click) > click,
      "no step after the branch",
    );
  });
});

describe("1254-S2 test:factory lists this file", () => {
  it("1254-S3 package.json lists the test and keeps earlier entries", () => {
    const t = JSON.parse(read("package.json")).scripts["test:factory"];
    assert.ok(t.includes("scripts/checks/e2eSignedInSetup1254.test.mjs"));
    assert.ok(t.includes("scripts/checks/e2eSignedIn1252.test.mjs"));
    assert.ok(t.includes("scripts/apple-music-match.test.mjs"));
  });
});
