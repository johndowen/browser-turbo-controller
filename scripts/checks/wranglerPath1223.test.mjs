import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { parse } from "yaml";

const CFG = "--config packages/server/cloud/cloudflare/wrangler.toml";
const files = {
  ci: readFileSync(".github/workflows/ci.yml", "utf8"),
  cft: readFileSync(".github/workflows/cloudflare-test.yml", "utf8"),
};

function wranglerSteps() {
  const found = [];
  for (const [file, text] of Object.entries(files)) {
    const jobs = parse(text).jobs;
    for (const [id, j] of Object.entries(jobs)) {
      const steps = j.steps ?? [];
      if (!steps.some((s) => /pnpm install/.test(s.run ?? ""))) continue;
      for (const step of steps) {
        if (!/wrangler/.test(step.run ?? "")) continue;
        found.push({
          file,
          jobName: j.name ?? id,
          job: j,
          step,
          label: `${file === "ci" ? "ci.yml" : "cloudflare-test.yml"} ${j.name ?? id}`,
        });
      }
    }
  }
  return found;
}
const byLabel = (l) => wranglerSteps().find((s) => s.label === l);

describe("1223-S1 wrangler runs with pnpm exec from the repo root", () => {
  it("1223-S1 finds exactly three steps, all pnpm exec wrangler", () => {
    const steps = wranglerSteps();
    assert.deepEqual(steps.map((s) => s.label).sort(), [
      "ci.yml Cloudflare bundle check",
      "ci.yml Cloudflare production build",
      "cloudflare-test.yml build",
    ]);
    const bad = steps.filter(
      (s) =>
        !s.step.run.startsWith("pnpm exec wrangler ") ||
        / (--filter|-C|--dir) /.test(s.step.run) ||
        "working-directory" in s.step,
    );
    assert.deepEqual(
      bad.map((s) => s.label),
      [],
      "steps not using pnpm exec wrangler from the root",
    );
    for (const t of Object.values(files))
      assert.ok(!t.includes("packages/deploy/node_modules/.bin/wrangler"));
  });
});

describe("1223-S2 wrangler steps keep their arguments", () => {
  const uploads = (s) =>
    s.job.steps.find((x) => /upload-artifact/.test(x.uses ?? ""));
  for (const label of [
    "ci.yml Cloudflare production build",
    "cloudflare-test.yml build",
  ]) {
    it(`1223-S2 ${label} bundles into worker-bundle`, () => {
      const s = byLabel(label);
      assert.equal(
        s?.step.run.trim(),
        `pnpm exec wrangler deploy --dry-run --outdir "$GITHUB_WORKSPACE/worker-bundle" ${CFG}`,
      );
      assert.match(uploads(s).with.path, /^worker-bundle$/m);
    });
  }
  it("1223-S2 bundle check bundles into the workspace with no upload", () => {
    const s = byLabel("ci.yml Cloudflare bundle check");
    assert.equal(
      s?.step.run.trim(),
      `pnpm exec wrangler deploy --dry-run --outdir "$GITHUB_WORKSPACE/worker-bundle" ${CFG}`,
    );
    assert.equal(uploads(s), undefined);
  });
});

describe("1223-S3 test:factory lists this file", () => {
  it("1223-S3 package.json test:factory includes the test", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    assert.ok(
      pkg.scripts["test:factory"].includes(
        "scripts/checks/wranglerPath1223.test.mjs",
      ),
    );
  });
});

const deployJobs = () => {
  const out = [];
  const ciJob = Object.values(parse(files.ci).jobs).find(
    (j) => j.name === "Cloudflare production",
  );
  out.push(["ci.yml Cloudflare production", ciJob]);
  const cftJobs = parse(files.cft).jobs;
  out.push(["cloudflare-test.yml deploy", cftJobs.deploy]);
  return out;
};

describe("1223-S4 the deploy jobs keep their own wrangler install", () => {
  for (const [label, j] of deployJobs()) {
    it(`1223-S4 ${label} installs wrangler under RUNNER_TEMP and deploys`, () => {
      assert.ok(j, label);
      const body = JSON.stringify(j);
      const runs = (j.steps ?? []).map((s) => s.run ?? "").join("\n");
      assert.ok(
        runs.includes(
          'npm install --prefix "$RUNNER_TEMP/wrangler" wrangler@4.171.1',
        ),
      );
      assert.ok(
        runs.includes(
          `$RUNNER_TEMP/wrangler/node_modules/.bin/wrangler deploy ${CFG} --no-bundle worker-bundle/worker.js`,
        ),
      );
      assert.ok(
        runs.includes(
          "$RUNNER_TEMP/wrangler/node_modules/.bin/wrangler secret put",
        ),
      );
      for (const bad of ["pnpm install", "pnpm exec", "FACTORY_PACKAGES_TOKEN"])
        assert.ok(!body.includes(bad), bad);
    });
  }
});

describe("1223-S5 the deploy-install check", () => {
  it("1223-S5 reports no problems for this repository's workflows", async () => {
    const { projectChecks } = await import("./projectLayer.mjs");
    const { readdirSync } = await import("node:fs");
    const check = projectChecks.find((c) => c.name === "deploy-install");
    assert.ok(check);
    const ctx = {
      read: (f) => readFileSync(f, "utf8"),
      list: (dir) =>
        readdirSync(dir, { recursive: true, withFileTypes: true })
          .filter((e) => e.isFile())
          .map((e) => `${e.parentPath}/${e.name}`.replace(/^\.\//, ""))
          .filter((p) => !p.includes("node_modules")),
    };
    assert.deepEqual(check.run(ctx), []);
  });
});

describe("1223-S6 .npmrc", () => {
  it("1223-S6 still contains node-linker=hoisted", () => {
    assert.match(readFileSync(".npmrc", "utf8"), /^node-linker=hoisted$/m);
  });
});
