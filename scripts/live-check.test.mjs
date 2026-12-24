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

describe("1825", () => {
  it("1825-S1 the webkit-phone project and the platforms ledger", () => {
    const config = readFileSync("playwright.config.ts", "utf8");
    assert.match(config, /name: "webkit-phone"/);
    assert.match(config, /browserName: "webkit"/);
    assert.match(config, /width: 390/);
    assert.match(config, /e2e\/\.state\/setup-done-webkit\.json/);
    for (const f of ["workouts", "remaining-screens", "sync-intervals"]) {
      assert.match(config, new RegExp(`\\*\\*/${f}-layout\\.spec\\.ts`));
    }
    const ledger = JSON.parse(
      readFileSync("scripts/checks/guardrails.json", "utf8"),
    );
    const rule = (ledger.guardrails ?? ledger).find(
      (r) => r.check === "platforms",
    );
    assert.ok(
      rule.supported.some(
        (s) => /iPhone Safari/.test(s.platform) && s.project === "webkit-phone",
      ),
    );
    assert.ok(!rule.unsupported.some((s) => s.platform === "iPhone Safari"));
  });
  it("1825-S2 e2ePlan installs WebKit only for a list holding webkit-phone", async () => {
    const { e2ePlan } = await import("./e2e.mjs");
    const saved = process.env.CI;
    try {
      process.env.CI = "1";
      assert.deepEqual(e2ePlan("[webkit-phone] › a.spec.ts"), {
        install: "pnpm exec playwright install --with-deps webkit",
        webkit: true,
      });
      delete process.env.CI;
      assert.deepEqual(e2ePlan("[webkit-phone] › a.spec.ts"), {
        install: "pnpm exec playwright install webkit",
        webkit: true,
      });
      assert.deepEqual(e2ePlan("[phone] › a\n[desktop] › b"), {
        install: null,
        webkit: false,
      });
    } finally {
      if (saved === undefined) delete process.env.CI;
      else process.env.CI = saved;
    }
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    assert.equal(pkg.scripts["test:e2e"], "node scripts/e2e.mjs");
  });
  it("1825-S3 helpers name the webkit state and global set-up saves it", () => {
    const helpers = readFileSync("e2e/helpers.ts", "utf8");
    assert.match(
      helpers,
      /export const SETUP_DONE_WEBKIT_STATE\s*=\s*"e2e\/\.state\/setup-done-webkit/,
    );
    const setup = readFileSync("e2e/global-setup.ts", "utf8");
    assert.match(
      setup,
      /import \{[^}]*\bwebkit\b[^}]*\} from "@playwright\/test"/,
    );
    assert.match(setup, /process\.env\.E2E_WEBKIT === "1"/);
    assert.match(setup, /SETUP_DONE_WEBKIT_STATE/);
  });
});

describe("1834", () => {
  it("1834-S2 the webkit-phone project lists the tagged layout sweep tests", () => {
    const run = spawnSync(
      "pnpm",
      ["exec", "playwright", "test", "--list", "--project=webkit-phone"],
      { encoding: "utf8" },
    );
    assert.equal(run.status, 0, run.stderr);
    const lines = run.stdout.split("\n");
    const sweep = lines
      .filter((l) => l.includes("[webkit-phone] › layout-sweep.spec.ts:"))
      .map((l) => l.split(" › ").pop().trim())
      .sort();
    assert.deepEqual(
      sweep,
      [
        "every main screen fits the width, with every control inside it",
        "the New Workout start-point choice, Help and the Calendar with Plan ahead open fit the width",
        "1354-S2 the sign-in screen offers one primary action, fits the width and cannot be dismissed into the app",
        "1354-S2 the sign-in screen says the sign-in service is unreachable and offers to try again",
        "Account, signed in, and its delete dialog open, deleting and failed, fit the width",
        "1835-S3 the return from Google sign-in lands signed in on Settings and fits the width",
        "Account sync panel fits the width while syncing, failed and synced",
        "the sign-in screen shows its explanation and fits the width",
        "the sign-in screen shows a sign-in failure with a way out and fits the width",
        "the Fitness charts show a scale and dates that do not overlap or clip on every range",
      ].sort(),
    );
    for (const bad of [
      "bluetooth.spec",
      "devices-layout.spec",
      "preride-pair-1504.spec",
      "Ride screen",
      "Remote",
    ]) {
      assert.ok(
        !lines.some((l) => l.includes("[webkit-phone]") && l.includes(bad)),
        bad,
      );
    }
  });
});
