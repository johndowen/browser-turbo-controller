import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parse } from "yaml";

const OUT = '--outdir "$GITHUB_WORKSPACE/worker-bundle"';
const ci = parse(readFileSync(".github/workflows/ci.yml", "utf8"));
const cft = parse(
  readFileSync(".github/workflows/cloudflare-test.yml", "utf8"),
);
const jobByName = (wf, name) =>
  Object.values(wf.jobs).find((j) => j.name === name);

describe("1228-S1 every bundle step writes to the absolute worker-bundle", () => {
  it("1228-S1 each pnpm exec wrangler deploy --dry-run step uses the workspace outdir", () => {
    const steps = [];
    for (const [file, wf] of [
      ["ci.yml", ci],
      ["cloudflare-test.yml", cft],
    ])
      for (const [id, j] of Object.entries(wf.jobs))
        for (const s of j.steps ?? [])
          if ((s.run ?? "").includes("pnpm exec wrangler deploy --dry-run"))
            steps.push({ label: `${file} ${j.name ?? id}`, run: s.run });
    assert.equal(steps.length, 3);
    assert.deepEqual(
      steps.filter((s) => !s.run.includes(` ${OUT} `)).map((s) => s.label),
      [],
      "steps without the absolute outdir",
    );
  });
});

describe("1228-S2 the PR bundle check runs the production bundle command", () => {
  it("1228-S2 bundle check step equals the production build step and is followed by a worker.js check", () => {
    const build = jobByName(ci, "Cloudflare production build");
    const check = jobByName(ci, "Cloudflare bundle check");
    const isBundle = (s) => (s.run ?? "").includes("wrangler deploy --dry-run");
    const prod = build.steps.find(isBundle);
    const i = check.steps.findIndex(isBundle);
    assert.ok(prod && i >= 0);
    assert.equal(check.steps[i].run.trim(), prod.run.trim());
    assert.equal(
      check.steps[i + 1]?.run?.trim(),
      "test -f worker-bundle/worker.js",
    );
  });
});
