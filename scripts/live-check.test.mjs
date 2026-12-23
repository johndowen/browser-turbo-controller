import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
  it("1581-S1 factory settings name the live site and the live command", () => {
    const s = JSON.parse(readFileSync("factory.settings.json", "utf8"));
    assert.equal(s.ci.liveSiteUrl, "https://btc.johndowen.workers.dev");
    assert.equal(s.verify.live.command, "node scripts/live-check.mjs");
  });
  it("1581-S2 the live config lists the live test with the site address", () => {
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
  it("1581-S3 the main browser suite does not list the live test", () => {
    const r = spawnSync("pnpm", ["exec", "playwright", "test", "--list"], {
      encoding: "utf8",
    });
    assert.ok(r.stdout.includes("navigation-settings.spec.ts"));
    assert.ok(!r.stdout.includes("fitness-settings.live"));
  });
});

it("1794-S1 the live test answers the season dialog Your season with Not now", () => {
  const source = readFileSync(
    new URL("../e2e/live/fitness-settings.live.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /Your season/);
  assert.match(source, /Not now/);
});

it("1800-S1 the live test registers its season handler before the first goto and holds no isVisible", () => {
  const source = readFileSync(
    new URL("../e2e/live/fitness-settings.live.ts", import.meta.url),
    "utf8",
  );
  const handler = source.indexOf("page.addLocatorHandler");
  const goto = source.indexOf("page.goto");
  assert.ok(handler >= 0, "addLocatorHandler is called");
  assert.ok(goto >= 0 && handler < goto, "handler comes before goto");
  assert.ok(!source.includes("isVisible("));
});
