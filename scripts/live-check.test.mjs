import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { liveCheckPlan, runLiveCheck } from "./live-check.mjs";

const SITE_URL = "https://btc.johndowen.workers.dev";

describe("1580", () => {
  it("1580-S1 a missing secret or site address gives a not-set-up message", () => {
    assert.deepEqual(liveCheckPlan({ LIVE_SITE_URL: SITE_URL }), {
      run: false,
      message:
        "Live check not set up: add the VERIFY_USER and VERIFY_PASSWORD repository secrets.",
    });
    assert.deepEqual(
      liveCheckPlan({ VERIFY_USER: "rider", VERIFY_PASSWORD: "424242" }),
      {
        run: false,
        message: "Live check not set up: LIVE_SITE_URL is not set.",
      },
    );
  });
  it("1580-S2 a full set-up plans install, browser and the live test", () => {
    assert.deepEqual(
      liveCheckPlan({
        LIVE_SITE_URL: SITE_URL,
        VERIFY_USER: "rider",
        VERIFY_PASSWORD: "424242",
      }),
      {
        run: true,
        commands: [
          "pnpm install --frozen-lockfile",
          "pnpm exec playwright install --with-deps chromium",
          "pnpm exec playwright test --config playwright.live.config.ts",
        ],
      },
    );
  });
  it("1580-S3 runLiveCheck skips quietly or stops at the first failure", () => {
    const calls = [];
    const lines = [];
    const none = (c, e) => {
      calls.push([c, e]);
      return 0;
    };
    assert.equal(
      runLiveCheck({ LIVE_SITE_URL: SITE_URL }, none, (l) => lines.push(l)),
      0,
    );
    assert.equal(calls.length, 0);
    assert.deepEqual(lines, [
      "Live check not set up: add the VERIFY_USER and VERIFY_PASSWORD repository secrets.",
    ]);
    const env = {
      LIVE_SITE_URL: SITE_URL,
      VERIFY_USER: "rider",
      VERIFY_PASSWORD: "424242",
    };
    const codes = [0, 1];
    const run = (c, e) => {
      calls.push([c, e]);
      return codes[calls.length - 1];
    };
    assert.equal(
      runLiveCheck(env, run, (l) => lines.push(l)),
      1,
    );
    assert.equal(calls.length, 2);
    assert.equal(calls[0][0], "pnpm install --frozen-lockfile");
    assert.equal(
      calls[1][0],
      "pnpm exec playwright install --with-deps chromium",
    );
    assert.equal(calls[0][1], env);
    assert.equal(calls[1][1], env);
    assert.ok(!lines.some((l) => l.includes("rider") || l.includes("424242")));
  });
});

describe("1581", () => {
  it("1581-S1 factory settings name the live site and the live command", async () => {
    const { readFileSync } = await import("node:fs");
    const s = JSON.parse(readFileSync("factory.settings.json", "utf8"));
    assert.equal(s.ci.liveSiteUrl, "https://btc.johndowen.workers.dev");
    assert.equal(s.verify.live.command, "node scripts/live-check.mjs");
  });
  it("1581-S2 the live config lists the live test with the site address", async () => {
    const { spawnSync } = await import("node:child_process");
    const r = spawnSync(
      "pnpm",
      [
        "exec",
        "playwright",
        "test",
        "--config",
        "playwright.live.config.ts",
        "--list",
      ],
      { encoding: "utf8", env: { ...process.env, LIVE_SITE_URL: SITE_URL } },
    );
    assert.match(r.stdout, /fitness-settings\.live\.ts/);
  });
  it("1581-S3 the main browser suite does not list the live test", async () => {
    const { spawnSync } = await import("node:child_process");
    const r = spawnSync("pnpm", ["exec", "playwright", "test", "--list"], {
      encoding: "utf8",
    });
    assert.ok(r.stdout.includes("navigation-settings.spec.ts"));
    assert.ok(!r.stdout.includes("fitness-settings.live"));
  });
});
