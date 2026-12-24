import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { ledgerCheckNames, projectChecks } from "./projectLayer.mjs";
import { testFactoryFiles } from "./testFactoryFiles.mjs";
import { WORLD_TEST_TIMEOUT_MS } from "./worldTestTimeout.mjs";

const CFG = "--config packages/server/cloud/cloudflare/wrangler.toml";
const WF = ".github/workflows";
const ciText = readFileSync(`${WF}/ci.yml`, "utf8");
const check = projectChecks.find((c) => c.name === "deploy-only-production");
const run = (files) => {
  const all = { ...files };
  if (!all[`${WF}/ci.yml`]) all[`${WF}/ci.yml`] = ciText;
  return (
    check?.run({
      list: () => Object.keys(all),
      read: (f) => all[f],
    }) ?? ["check missing"]
  );
};
const sample = (name, steps) => `name: Sample
jobs:
  j:
    name: ${name}
    runs-on: ubuntu-latest
    steps:
${steps}
`;
const stepRun = (cmd) => `      - name: Step\n        run: ${cmd}`;
const one = (name, cmd, path = `${WF}/sample.yml`) =>
  run({ [path]: sample(name, stepRun(cmd)) });

describe("1239-S1 workflows", () => {
  it("1239-S1 cloudflare-test.yml is gone", () => {
    assert.deepEqual(readdirSync(WF).sort(), [
      "approval.yml",
      "ci.yml",
      "factory-approval.yml",
      "factory-ci.yml",
      "factory-smoke.yml",
      "incidents.yml",
    ]);
  });
});

describe("1239-S2 no mention", () => {
  it("1239-S2 no tracked file mentions cloudflare-test", () => {
    const needle = ["cloudflare", "test"].join("-");
    const tracked = spawnSync("git", ["ls-files"], { encoding: "utf8" })
      .stdout.split("\n")
      .filter(Boolean);
    assert.deepEqual(
      tracked.filter((f) => f.includes(needle)),
      [],
    );
    const searched = tracked.filter(
      (f) =>
        existsSync(f) &&
        f !== "scripts/checks/deployOnlyProduction1239.test.mjs" &&
        f !== "scripts/checks/guardrails.json",
    );
    const hits = searched.filter((f) => {
      try {
        return readFileSync(f, "utf8").includes(needle);
      } catch {
        return false;
      }
    });
    assert.deepEqual(hits, []);
  });
});

describe("1239-S3 registered", () => {
  it("1239-S3 exactly one check and it is in ledgerCheckNames", () => {
    assert.equal(
      projectChecks.filter((c) => c.name === "deploy-only-production").length,
      1,
    );
    assert.ok(ledgerCheckNames.includes("deploy-only-production"));
  });
});

describe("1239-S4 to S10 the check", () => {
  it("1239-S4 a preview job that deploys fails", () => {
    const p = one("Preview", `npx wrangler deploy ${CFG}`);
    assert.ok(
      p.some(
        (x) =>
          x.includes(".github/workflows/sample.yml") &&
          x.includes('job "Preview"'),
      ),
      p.join("\n"),
    );
  });
  it("1239-S5 a secret put in another job fails", () => {
    const p = one(
      "Other",
      `$RUNNER_TEMP/wrangler/node_modules/.bin/wrangler secret put DATABASE_URL ${CFG}`,
    );
    assert.ok(p.some((x) => x.includes("sample.yml") && x.includes('"Other"')));
  });
  for (const cmd of [
    "wrangler versions deploy",
    "wrangler versions upload",
    "wrangler rollback",
    "wrangler secret bulk secrets.json",
    "wrangler versions secret put X",
    "pnpm exec wrangler deploy",
  ])
    it(`1239-S6 ${cmd} fails`, () => {
      const p = one("Other", cmd);
      assert.ok(
        p.some((x) => x.includes("sample.yml") && x.includes('"Other"')),
      );
    });
  it("1239-S7 wrangler-action without a command fails", () => {
    const p = run({
      [`${WF}/sample.yml`]: sample(
        "Other",
        "      - uses: cloudflare/wrangler-action@v3",
      ),
    });
    assert.ok(p.some((x) => x.includes("sample.yml") && x.includes('"Other"')));
  });
  it("1239-S8 the production job name in another file fails", () => {
    const p = one(
      "Cloudflare production",
      "wrangler deploy",
      `${WF}/other.yml`,
    );
    assert.ok(p.some((x) => x.includes("other.yml")));
  });
  it("1239-S9 a real deploy in the bundle check job fails", () => {
    const edited = ciText.replace(
      /( {2}cloudflare-bundle-check:\n[\s\S]*?\n)( {2}smoke:)/,
      `$1      - name: Sneaky\n        run: pnpm exec wrangler deploy ${CFG}\n$2`,
    );
    assert.notEqual(edited, ciText);
    const p = run({ [`${WF}/ci.yml`]: edited });
    assert.ok(
      p.some(
        (x) =>
          x.includes("ci.yml") && x.includes('job "Cloudflare bundle check"'),
      ),
      p.join("\n"),
    );
  });
  it("1239-S10 a dry-run bundle passes", () => {
    assert.deepEqual(
      one(
        "Other",
        `pnpm exec wrangler deploy --dry-run --outdir "$GITHUB_WORKSPACE/worker-bundle" ${CFG}`,
      ),
      [],
    );
  });
});

describe("1239-S11 to S14 this repository", () => {
  const realCtx = {
    list: (d) => readdirSync(d).map((f) => `${d}/${f}`),
    read: (f) => readFileSync(f, "utf8"),
  };
  it("1239-S11 passes on the real workflows", () => {
    assert.ok(check);
    assert.deepEqual(check.run(realCtx), []);
  });
  it("1239-S12 check:repo exits 0 and runs the check", () => {
    const r = spawnSync("pnpm", ["check:repo"], {
      encoding: "utf8",
      timeout: WORLD_TEST_TIMEOUT_MS,
    });
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    assert.match(`${r.stdout}${r.stderr}`, /deploy-only-production/);
  });
  it("1239-S13 the ledger entry", () => {
    const entries = JSON.parse(
      readFileSync("scripts/checks/guardrails.json", "utf8"),
    ).filter((e) => e.check === "deploy-only-production");
    assert.equal(entries.length, 1);
    assert.equal(entries[0].kind, "mechanical");
    assert.match(entries[0].incident, /#1239/);
    assert.ok(
      entries[0].incident.includes(
        "scripts/checks/deployOnlyProduction1239.test.mjs",
      ),
    );
  });
  it("1239-S14 test:factory lists both files", () => {
    const t = testFactoryFiles();
    assert.ok(t.includes("scripts/checks/deployOnlyProduction1239.test.mjs"));
    assert.ok(t.includes("scripts/checks/dataLayer.test.mjs"));
    assert.ok(t.includes("scripts/checks/storageRules.test.mjs"));
    assert.ok(t.includes("scripts/checks/reloadRule.test.mjs"));
    assert.ok(t.includes("scripts/checks/riderSettingsRule.test.mjs"));
  });
});

const BASE = "291d125";
const jobBlock = (text, id) => {
  const m = text.match(new RegExp(`^  ${id}:\\n(?:(?:    .*|)\\n)*`, "m"));
  return m ? m[0] : null;
};
const withoutSteps1892 = (block) =>
  block.replace(
    / {6}- name: (?:Upload source maps to Sentry, then remove them from the deploy|Check that no source maps are deployed)\n(?: {8}.*\n| {10}.*\n| {12}.*\n)+/g,
    "",
  );
const baseCi = spawnSync("git", ["show", `${BASE}:${WF}/ci.yml`], {
  encoding: "utf8",
}).stdout;

describe("1239-S15 production jobs unchanged", () => {
  it("1239-S15 cloudflare-build and cloudflare blocks are identical", () => {
    for (const id of ["cloudflare-build", "cloudflare"]) {
      assert.ok(jobBlock(ciText, id));
      assert.equal(
        withoutSteps1892(jobBlock(ciText, id)),
        jobBlock(baseCi, id),
      );
    }
    const prod = jobBlock(ciText, "cloudflare");
    assert.match(prod, /needs: \[checks, cloudflare-build\]/);
    assert.match(prod, /environment: production/);
    assert.match(prod, /group: production-deploy/);
    assert.match(
      jobBlock(ciText, "cloudflare-build"),
      /Refuse a commit that is not on main/,
    );
  });
});

describe("1239-S16 vercel jobs unchanged", () => {
  it("1239-S16 deploy and smoke blocks are identical", () => {
    for (const id of ["deploy", "smoke"]) {
      assert.ok(jobBlock(ciText, id));
      assert.equal(jobBlock(ciText, id), jobBlock(baseCi, id));
    }
    if (check) {
      const only = check.run({
        list: () => [`${WF}/ci.yml`],
        read: () => ciText,
      });
      assert.deepEqual(
        only.filter((p) => p.includes('job "Deploy')),
        [],
      );
    }
  });
});

describe("1239-S17 deploy-install", () => {
  it("1239-S17 deploy-install reports nothing on the workflows", () => {
    const di = projectChecks.find((c) => c.name === "deploy-install");
    assert.ok(di);
    assert.deepEqual(
      di.run({
        list: (d) => readdirSync(d).map((f) => `${d}/${f}`),
        read: (f) => readFileSync(f, "utf8"),
      }),
      [],
    );
  });
});

describe("1239-S19 other tests keep their names", () => {
  it("1239-S19 1228 and 1223 expectations are in place", () => {
    const t = (f) => readFileSync(`scripts/checks/${f}`, "utf8");
    assert.match(
      t("wranglerPath1223.test.mjs"),
      /1223-S1 finds exactly two steps/,
    );
    assert.ok(
      t("wranglerPath1223.test.mjs").includes("ci.yml Cloudflare bundle check"),
    );
    assert.ok(
      t("wranglerPath1223.test.mjs").includes(
        "ci.yml Cloudflare production build",
      ),
    );
    assert.match(t("workerBundle1228.test.mjs"), /1228-S1/);
    for (const f of [
      "deployNoDevTools1210.test.mjs",
      "wranglerPath1223.test.mjs",
      "workerBundle1228.test.mjs",
    ])
      assert.ok(!t(f).includes("cloudflare" + "-test"));
  });
});
