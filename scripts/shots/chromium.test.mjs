import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";

const { chromiumPath } = await import("./chromium.mjs").catch(() => ({}));
const chrome = "/usr/bin/google-chrome";

describe("chromiumPath", () => {
  it("1889-S1 returns undefined when Playwright's Chromium exists", () => {
    assert.equal(typeof chromiumPath, "function");
    assert.equal(
      chromiumPath?.("/pw/chrome", (p) => p === "/pw/chrome"),
      undefined,
    );
    assert.equal(
      chromiumPath?.("/pw/chrome", (p) => p === "/pw/chrome" || p === chrome),
      undefined,
    );
  });
  it("1889-S2 returns the installed Chrome when only it exists", () => {
    assert.equal(
      chromiumPath?.("/pw/chrome", (p) => p === chrome),
      chrome,
    );
  });
  it("1889-S3 throws when neither exists", () => {
    assert.throws(() => chromiumPath("/pw/chrome", () => false), {
      message:
        "No Chromium: neither Playwright's Chromium at /pw/chrome nor /usr/bin/google-chrome exists.",
    });
  });
  it("1889-S4 the config, global setup and shots script use chromiumPath", () => {
    for (const file of [
      "playwright.config.ts",
      "e2e/global-setup.ts",
      "scripts/shots.mjs",
    ]) {
      assert.ok(
        fs
          .readFileSync(file, "utf8")
          .includes("chromiumPath(chromium.executablePath())"),
        file,
      );
    }
    const shots = fs.readFileSync("scripts/shots.mjs", "utf8");
    assert.ok(!shots.includes('"install"'));
    assert.ok(!shots.includes("execFileSync"));
  });
});
