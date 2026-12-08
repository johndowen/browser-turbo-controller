import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const ci = readFileSync(".github/workflows/ci.yml", "utf8");

function job(name: string): string {
  const parts = ci.split(/\n(?= {2}[a-z-]+:\n)/);
  const found = parts.find((p) =>
    new RegExp(`^\\s*name: ${name}$`, "m").test(p),
  );
  return found ?? "";
}
function ifLine(block: string): string {
  return block.match(/^ {4}if: (.*)$/m)?.[1] ?? "";
}
const base =
  "github.event_name == 'workflow_dispatch' && needs.checks.result != 'failure' && needs.checks.result != 'cancelled'";

describe("1141 one variable chooses the cloud", () => {
  it("1141-S1 Vercel jobs and Cloudflare job are gated by DEPLOY_TARGET", () => {
    const build = ifLine(job("Vercel production build"));
    const deploy = ifLine(job("Vercel production"));
    const cf = ifLine(job("Cloudflare production"));
    for (const l of [build, deploy]) {
      assert.ok(l.includes(base), l);
      assert.match(l, /vars\.DEPLOY_TARGET == ''/);
      assert.match(l, /vars\.DEPLOY_TARGET == 'vercel'/);
    }
    assert.ok(cf.includes(base), cf);
    assert.match(cf, /vars\.DEPLOY_TARGET == 'cloudflare'/);
    assert.doesNotMatch(cf, /DEPLOY_TARGET == 'vercel'/);
  });

  it("1141-S2 Cloudflare job deploys the Worker with its secrets", () => {
    const cf = job("Cloudflare production");
    assert.match(
      cf,
      /actions\/checkout@v7[\s\S]*ref: \$\{\{ needs\.checks\.outputs\.sha \|\| inputs\.sha \}\}/,
    );
    assert.match(cf, /merge-base --is-ancestor "\$COMMIT" origin\/main/);
    assert.match(
      cf,
      /VITE_CLERK_PUBLISHABLE_KEY: \$\{\{ vars\.VITE_CLERK_PUBLISHABLE_KEY \}\}/,
    );
    assert.match(
      cf,
      /wrangler deploy --config cloud\/cloudflare\/wrangler\.toml/,
    );
    assert.match(
      cf,
      /DATABASE_URL: \$\{\{ secrets\.CLOUDFLARE_DATABASE_URL \}\}/,
    );
    assert.match(cf, /CLERK_SECRET_KEY: \$\{\{ secrets\.CLERK_SECRET_KEY \}\}/);
    assert.match(cf, /TOKEN_KEYS: \$\{\{ secrets\.TOKEN_KEYS \}\}/);
    assert.match(cf, /secret put TOKEN_KEYS/);
  });

  it("1141-S3 Smoke check runs after whichever production job ran", () => {
    const smoke = job("Smoke check");
    assert.match(smoke, /needs: \[checks, deploy, cloudflare\]/);
    const l = ifLine(smoke);
    assert.match(l, /needs\.deploy\.result == 'success'/);
    assert.match(l, /needs\.cloudflare\.result == 'success'/);
  });

  it("1141-S4 Vercel build sets production TOKEN_KEYS before vercel pull", () => {
    const b = job("Vercel production build");
    const set = b.indexOf("vercel@latest env");
    const pull = b.indexOf("vercel@latest pull");
    assert.ok(set > 0, "no vercel env step");
    assert.ok(set < pull, "env step must come before pull");
    assert.match(b, /TOKEN_KEYS: \$\{\{ secrets\.TOKEN_KEYS \}\}/);
    assert.match(b, /TOKEN_KEYS production/);
  });

  it("1141-S5 docs/switching-cloud.md explains the switch", () => {
    assert.ok(existsSync("docs/switching-cloud.md"));
    const d = readFileSync("docs/switching-cloud.md", "utf8");
    for (const w of [
      "DEPLOY_TARGET",
      "cloudflare",
      "vercel",
      "LIVE_SITE_URL",
      "CI and deploy",
      "newest commit of main",
      "CLOUDFLARE_DATABASE_URL",
      "CLERK_SECRET_KEY",
      "TOKEN_KEYS",
      "VERCEL_TOKEN",
      "1Password",
      "dashboard",
    ]) {
      assert.ok(d.includes(w), `missing ${w}`);
    }
  });
});

const buildVars = [
  "VITE_CLERK_PUBLISHABLE_KEY",
  "VITE_SPOTIFY_CLIENT_ID",
  "VITE_APPLE_MUSIC_TOKEN",
  "VITE_SENTRY_DSN",
];

describe("1144 Spotify, Apple Music and error reporting on Cloudflare", () => {
  it("1144-S1 Cloudflare production build gets the four VITE variables", () => {
    const cf = job("Cloudflare production");
    for (const v of buildVars) {
      assert.ok(cf.includes(`${v}: \${{ vars.${v} }}`), v);
    }
  });

  it("1144-S2 cloudflare-test build gets the four VITE variables", () => {
    const wf = readFileSync(".github/workflows/cloudflare-test.yml", "utf8");
    for (const v of buildVars) {
      assert.ok(wf.includes(`${v}: \${{ vars.${v} }}`), v);
    }
  });

  it("1144-S3 switching-cloud doc lists the variables and the Spotify redirect URI", () => {
    const doc = readFileSync("docs/switching-cloud.md", "utf8");
    for (const v of buildVars) assert.ok(doc.includes(`\`${v}\``), v);
    assert.ok(doc.includes("<address>/spotify-callback.html"));
    assert.match(doc, /redirect URI/);
  });

  it("1144-S4 deploy target rules in ci.yml stay as 1141-S1 to 1141-S5 prove", () => {
    const build = ifLine(job("Vercel production build"));
    const deploy = ifLine(job("Vercel production"));
    const cf = ifLine(job("Cloudflare production"));
    for (const l of [build, deploy]) {
      assert.ok(l.includes(base), l);
      assert.match(l, /vars\.DEPLOY_TARGET == ''/);
      assert.match(l, /vars\.DEPLOY_TARGET == 'vercel'/);
    }
    assert.ok(cf.includes(base), cf);
    assert.match(cf, /vars\.DEPLOY_TARGET == 'cloudflare'/);
    assert.doesNotMatch(cf, /DEPLOY_TARGET == 'vercel'/);
  });
});
