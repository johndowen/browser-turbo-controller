import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const repo = join(import.meta.dirname, "../../../..");
const ci = readFileSync(join(repo, ".github/workflows/ci.yml"), "utf8");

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

const buildVars = [
  "VITE_CLERK_PUBLISHABLE_KEY",
  "VITE_SPOTIFY_CLIENT_ID",
  "VITE_APPLE_MUSIC_TOKEN",
  "VITE_SENTRY_DSN",
];

describe("1144 Spotify, Apple Music and error reporting on Cloudflare", () => {
  it("1144-S1 Cloudflare production build gets the four VITE variables", () => {
    const cf = job("Cloudflare production build");
    for (const v of buildVars) {
      assert.ok(cf.includes(`${v}: \${{ vars.${v} }}`), v);
    }
  });

  it("1144-S2 cloudflare-test build gets the four VITE variables", () => {
    const wf = readFileSync(
      join(repo, ".github/workflows/cloudflare-test.yml"),
      "utf8",
    );
    for (const v of buildVars) {
      assert.ok(wf.includes(`${v}: \${{ vars.${v} }}`), v);
    }
  });

  it("1144-S3 switching-cloud doc lists the variables and the Spotify redirect URI", () => {
    const doc = readFileSync(join(repo, "docs/switching-cloud.md"), "utf8");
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
