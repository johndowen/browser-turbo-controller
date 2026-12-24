import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parse } from "yaml";

const ci = parse(readFileSync(".github/workflows/ci.yml", "utf8"));
const jobNamed = (name) => Object.values(ci.jobs).find((j) => j.name === name);
const build = jobNamed("Cloudflare production build");
const deploy = jobNamed("Cloudflare production");
const UP = "Upload source maps to Sentry, then remove them from the deploy";
const CHECK = "Check that no source maps are deployed";
const idx = (steps, pred) => steps.findIndex(pred);
const folder = (files) => {
  const d = mkdtempSync(join(tmpdir(), "sm1892-"));
  mkdirSync(join(d, "packages/web/dist/assets"), { recursive: true });
  for (const f of files)
    writeFileSync(join(d, "packages/web/dist/assets", f), "x");
  return d;
};
const bash = (script, cwd, env = {}) =>
  spawnSync("bash", ["-e", "-c", script], {
    cwd,
    env: { PATH: process.env.PATH, ...env },
    encoding: "utf8",
  });

describe("1892-S1 build job uploads source maps", () => {
  it("1892-S1 the step sits between the web build and the artifact upload", () => {
    const steps = build.steps;
    const ups = steps.filter((s) => s.name === UP);
    assert.equal(ups.length, 1);
    const b = idx(steps, (s) => s.run === "pnpm --filter web build");
    const u = steps.indexOf(ups[0]);
    const a = idx(steps, (s) =>
      String(s.uses).startsWith("actions/upload-artifact"),
    );
    assert.ok(b >= 0 && u > b && a > u);
    assert.deepEqual(ups[0].env, {
      SENTRY_AUTH_TOKEN: `\${{ secrets.SENTRY_AUTH_TOKEN }}`,
      SENTRY_ORG: `\${{ vars.SENTRY_ORG }}`,
      SENTRY_PROJECT: `\${{ vars.SENTRY_PROJECT }}`,
    });
    assert.ok(
      ups[0].run.includes(
        "pnpm dlx @sentry/cli@2 sourcemaps inject packages/web/dist",
      ),
    );
    assert.ok(
      ups[0].run.includes(
        'pnpm dlx @sentry/cli@2 sourcemaps upload --release "$GITHUB_SHA" packages/web/dist',
      ),
    );
  });
});

describe("1892-S2 the step without Sentry settings", () => {
  it("1892-S2 skips the upload and removes the maps", () => {
    const step = (build?.steps ?? []).find((s) => s.name === UP);
    assert.ok(step, "step exists");
    const d = folder(["main.js", "main.js.map"]);
    const r = bash(step.run, d, {
      SENTRY_AUTH_TOKEN: "",
      SENTRY_ORG: "",
      SENTRY_PROJECT: "",
    });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(
      r.stdout.includes(
        "Sentry source map upload skipped: SENTRY_AUTH_TOKEN (production secret), SENTRY_ORG or SENTRY_PROJECT (production variables) is not set.",
      ),
    );
    assert.ok(!existsSync(join(d, "packages/web/dist/assets/main.js.map")));
    assert.ok(existsSync(join(d, "packages/web/dist/assets/main.js")));
  });
});

describe("1892-S3 the deploy job refuses source maps", () => {
  it("1892-S3 the check step sits before the deploy and fails on maps", () => {
    const steps = deploy.steps;
    const c = idx(steps, (s) => s.name === CHECK);
    assert.ok(c >= 0, "step exists");
    assert.ok(c > idx(steps, (s) => s.name === "Check the downloaded files"));
    assert.ok(c < idx(steps, (s) => s.name === "Deploy the Worker"));
    const run = steps[c].run;
    const bad = bash(run, folder(["main.js", "main.js.map"]));
    assert.notEqual(bad.status, 0);
    assert.ok(
      (bad.stdout + bad.stderr).includes(
        "source maps remain in packages/web/dist",
      ),
    );
    assert.equal(bash(run, folder(["main.js"])).status, 0);
  });
});
