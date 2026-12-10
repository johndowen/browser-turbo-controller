import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { deployInstallProblems } from "./deployInstall.mjs";

const { devToolsInDependenciesProblems } = await import(
  "./devToolsInDependencies.mjs"
).catch(() => ({}));

import { projectChecks } from "./projectLayer.mjs";

const ctx = {
  read: (f) => readFileSync(f, "utf8"),
  list: (dir) =>
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => `${e.parentPath}/${e.name}`.replace(/^\.\//, ""))
      .filter((p) => !p.includes("node_modules")),
};
const ci = readFileSync(".github/workflows/ci.yml", "utf8");
const cft = readFileSync(".github/workflows/cloudflare-test.yml", "utf8");

function job(text, name) {
  const parts = text.split(/\n(?= {2}[a-z-]+:\n)/);
  return (
    parts.find((p) => new RegExp(`^ {4}name: ${name}$`, "m").test(p)) ?? ""
  );
}
const ifLine = (b) => b.match(/^ {4}if: (.*)$/m)?.[1] ?? "";
const base =
  "github.event_name == 'workflow_dispatch' && needs.checks.result != 'failure' && needs.checks.result != 'cancelled'";
const viteVars = [
  "VITE_CLERK_PUBLISHABLE_KEY",
  "VITE_SPOTIFY_CLIENT_ID",
  "VITE_APPLE_MUSIC_TOKEN",
  "VITE_SENTRY_DSN",
];
const toml = "packages/server/cloud/cloudflare/wrangler.toml";
const wranglerVersion =
  /packages\/deploy:\n\s+devDependencies:\n\s+wrangler:\n\s+specifier: [\d.]+\n\s+version: ([\d.]+)/.exec(
    readFileSync("pnpm-lock.yaml", "utf8"),
  )?.[1];
const noInstall = [
  /pnpm install/,
  /pnpm i /,
  /npm ci/,
  /npm install(?! --prefix)/,
  /pnpm\/action-setup/,
  /FACTORY_PACKAGES_TOKEN/,
  /NODE_AUTH_TOKEN/,
  /software-factory/,
];

describe("1210-S1 the Cloudflare production build job", () => {
  const b = job(ci, "Cloudflare production build");
  it("1210-S1 is gated, checks out main commits and builds", () => {
    assert.ok(b, "no job");
    assert.match(b, /^ {4}needs: checks$/m);
    const l = ifLine(b);
    assert.ok(l.includes(base), l);
    assert.match(l, /vars\.DEPLOY_TARGET == 'cloudflare'/);
    assert.doesNotMatch(l, /DEPLOY_TARGET == 'vercel'/);
    assert.match(b, /environment: production/);
    assert.match(
      b,
      /ref: \$\{\{ needs\.checks\.outputs\.sha \|\| inputs\.sha \}\}\n\s+fetch-depth: 0/,
    );
    assert.match(b, /git merge-base --is-ancestor "\$COMMIT" origin\/main/);
    assert.match(b, /npm\.pkg\.github\.com/);
    assert.match(b, /FACTORY_PACKAGES_TOKEN/);
    assert.match(b, /pnpm install --frozen-lockfile\s*$/m);
    assert.doesNotMatch(b, /pnpm install[^\n]*--filter/);
    assert.match(b, /pnpm --filter web build/);
    for (const v of viteVars)
      assert.ok(b.includes(`${v}: \${{ vars.${v} }}`), v);
  });
  it("1210-S1 bundles without deploying and uploads one artifact", () => {
    const b = job(ci, "Cloudflare production build");
    assert.match(b, /wrangler[^\n]* deploy[^\n]*--dry-run[^\n]*--outdir/);
    assert.ok(b.includes(toml));
    assert.equal((b.match(/actions\/upload-artifact/g) ?? []).length, 1);
    assert.match(b, /packages\/web\/dist/);
    assert.match(b, /bundle/);
    assert.doesNotMatch(b, /wrangler deploy(?![^\n]*--dry-run)/);
    assert.doesNotMatch(b, /wrangler secret/);
  });
});

describe("1210-S2 the Cloudflare production deploy job", () => {
  const d = () => job(ci, "Cloudflare production");
  it("1210-S2 needs the build and keeps its gates", () => {
    const b = d();
    assert.match(b, /^ {4}needs: \[checks, [a-z-]+\]$/m);
    const l = ifLine(b);
    assert.ok(l.includes(base), l);
    assert.match(l, /vars\.DEPLOY_TARGET == 'cloudflare'/);
    assert.match(b, /environment: production/);
    assert.match(b, /group: production-deploy/);
  });
  it("1210-S2 downloads the artifact and holds no workspace install or token", () => {
    const b = d();
    assert.match(b, /actions\/download-artifact/);
    assert.match(b, /packages\/web\/dist/);
    for (const re of noInstall) assert.doesNotMatch(b, re);
  });
  it("1210-S2 installs wrangler at the lockfile version and deploys the bundle", () => {
    const b = d();
    assert.equal(wranglerVersion, "4.171.1");
    assert.match(
      b,
      new RegExp(`wrangler@${wranglerVersion.replace(/\./g, "\\.")}`),
    );
    assert.match(b, /\$RUNNER_TEMP/);
    assert.match(
      b,
      /wrangler deploy --config packages\/server\/cloud\/cloudflare\/wrangler\.toml[^\n]*--no-bundle/,
    );
    assert.match(
      b,
      /DATABASE_URL: \$\{\{ secrets\.CLOUDFLARE_DATABASE_URL \}\}/,
    );
    assert.match(b, /CLERK_SECRET_KEY: \$\{\{ secrets\.CLERK_SECRET_KEY \}\}/);
    assert.match(b, /TOKEN_KEYS: \$\{\{ secrets\.TOKEN_KEYS \}\}/);
    for (const s of ["DATABASE_URL", "CLERK_SECRET_KEY", "TOKEN_KEYS"])
      assert.match(b, new RegExp(`wrangler secret put ${s}`));
  });
});

describe("1210-S3 the smoke check", () => {
  it("1210-S3 still needs the deploys", () => {
    const s = job(ci, "Smoke check");
    assert.match(s, /needs: \[checks, deploy, cloudflare\]/);
    assert.match(ifLine(s), /needs\.cloudflare\.result == 'success'/);
  });
});

describe("1210-S4 cloudflare-test.yml", () => {
  const jobs = cft.split(/\n(?= {2}[a-z-]+:\n)/).slice(1);
  const build =
    jobs.find((j) => /pnpm install --frozen-lockfile\s*$/m.test(j)) ?? "";
  const deploy =
    jobs.find((j) => /wrangler deploy/.test(j) && j !== build) ?? "";
  it("1210-S4 has a build job with the full install", () => {
    assert.ok(build, "no build job");
    assert.match(build, /FACTORY_PACKAGES_TOKEN/);
    assert.match(build, /npm\.pkg\.github\.com/);
    assert.doesNotMatch(build, /--filter "?web\.\.\./);
    for (const v of viteVars)
      assert.ok(build.includes(`${v}: \${{ vars.${v} }}`), v);
    assert.match(build, /--dry-run[^\n]*--outdir|--outdir[^\n]*--dry-run/);
    assert.match(build, /actions\/upload-artifact/);
  });
  it("1210-S4 has a separate deploy job with no install or token", () => {
    assert.ok(deploy, "no deploy job");
    assert.match(deploy, /needs: [a-z-]+/);
    assert.match(deploy, /actions\/download-artifact/);
    assert.match(deploy, /\$RUNNER_TEMP/);
    assert.match(
      deploy,
      new RegExp(`wrangler@${wranglerVersion.replace(/\./g, "\\.")}`),
    );
    for (const re of noInstall) assert.doesNotMatch(deploy, re);
    assert.match(
      deploy,
      /wrangler deploy --config packages\/server\/cloud\/cloudflare\/wrangler\.toml --no-bundle[^\n]*\| tee deploy\.log/,
    );
    assert.match(deploy, /DATABASE_URL: /);
    assert.match(deploy, /CLERK_SECRET_KEY: /);
    assert.match(
      deploy,
      /if \[ -n "\$TOKEN_KEYS" \]; then[^\n]*secret put TOKEN_KEYS/,
    );
    assert.match(
      deploy,
      /grep -o 'https:\/\/\[\^ \]\*workers\.dev' deploy\.log/,
    );
  });
});

describe("1210-S5 the repository's workflows", () => {
  it("1210-S5 the deploy-install check reads every workflow and passes", () => {
    const check = projectChecks.find((c) => c.name === "deploy-install");
    assert.deepEqual(check?.run(ctx), []);
    const seen = [];
    check.run({
      read: (f) => {
        seen.push(f);
        return ctx.read(f);
      },
      list: ctx.list,
    });
    for (const f of readdirSync(".github/workflows"))
      assert.ok(seen.includes(`.github/workflows/${f}`), f);
  });
});

const sample = (body) => `name: Sample
jobs:
  ship:
    name: Sample deploy
    steps:
${body}`;

describe("1210-S6 a filtered install in a deploy job", () => {
  it("1210-S6 fails and names the file and job", () => {
    const p = deployInstallProblems([
      [
        "sample.yml",
        sample(
          `      - run: pnpm install --frozen-lockfile --filter "web..." --filter deploy\n      - run: wrangler deploy --config x.toml\n`,
        ),
      ],
    ]);
    assert.ok(p.length >= 1);
    assert.ok(
      p.some((x) => x.includes("sample.yml") && x.includes("Sample deploy")),
    );
  });
});

describe("1210-S7 other installs and tokens in a deploy job", () => {
  const cases = {
    "npm ci": "      - run: npm ci\n",
    "bare npm install": "      - run: npm install\n",
    NODE_AUTH_TOKEN:
      "      - env:\n          NODE_AUTH_TOKEN: x\n        run: echo\n",
    FACTORY_PACKAGES_TOKEN:
      "      - env:\n          T: $" +
      "{{ secrets.FACTORY_PACKAGES_TOKEN }}\n        run: echo\n",
  };
  for (const cmd of [
    "wrangler deploy --config x.toml",
    "wrangler secret put A",
  ])
    for (const [what, step] of Object.entries(cases))
      it(`1210-S7 ${what} with ${cmd.split(" ")[1]} fails`, () => {
        const p = deployInstallProblems([
          ["sample.yml", sample(`${step}      - run: ${cmd}\n`)],
        ]);
        assert.ok(
          p.some(
            (x) => x.includes("sample.yml") && x.includes("Sample deploy"),
          ),
        );
      });
});

describe("1210-S8 a deploy job of a downloaded artifact", () => {
  it("1210-S8 passes", () => {
    const p = deployInstallProblems([
      [
        "sample.yml",
        sample(
          `      - uses: actions/download-artifact@v7\n      - run: npm install --prefix "$RUNNER_TEMP/wrangler" wrangler@4.171.1\n      - run: wrangler deploy --config x.toml --no-bundle dist/worker.js\n`,
        ),
      ],
    ]);
    assert.deepEqual(p, []);
    const bare = deployInstallProblems([
      [
        "sample.yml",
        sample(
          `      - run: npm install wrangler@4.171.1\n      - run: wrangler deploy --config x.toml --no-bundle dist/worker.js\n`,
        ),
      ],
    ]);
    assert.ok(bare.some((x) => x.includes("Sample deploy")));
  });
});

describe("1210-S9 a build job", () => {
  it("1210-S9 passes", () => {
    const p = deployInstallProblems([
      [
        "sample.yml",
        sample(
          `      - run: pnpm install --frozen-lockfile\n        env:\n          T: \${{ secrets.FACTORY_PACKAGES_TOKEN }}\n      - run: wrangler deploy --dry-run --outdir dist --config x.toml\n`,
        ),
      ],
    ]);
    assert.deepEqual(p, []);
  });
});

describe("1210-S10 the pull request bundle check", () => {
  it("1210-S10 runs on pull requests and never deploys", () => {
    const b = job(ci, "Cloudflare bundle check");
    assert.ok(b, "no job");
    assert.doesNotMatch(ifLine(b), /workflow_dispatch/);
    assert.doesNotMatch(b, /environment:/);
    assert.doesNotMatch(b, /merge-base/);
    assert.doesNotMatch(b, /upload-artifact/);
    assert.doesNotMatch(b, /wrangler deploy(?![^\n]*--dry-run)/);
    assert.doesNotMatch(b, /wrangler secret/);
    assert.match(b, /pnpm install --frozen-lockfile\s*$/m);
    assert.match(b, /pnpm --filter web build/);
    assert.match(b, /--dry-run[^\n]*--outdir/);
    assert.ok(b.includes(toml));
  });
});

describe("1210-S11 dev tools in dependencies", () => {
  const tools = [
    "@johndowen/software-factory",
    "wrangler",
    "vite",
    "vitest",
    "typescript",
    "@biomejs/biome",
    "@playwright/test",
    "playwright-core",
    "knip",
    "lefthook",
    "tsx",
    "@types/node",
  ];
  for (const t of tools) {
    it(`1210-S11 ${t} under dependencies fails, under devDependencies passes`, () => {
      assert.ok(devToolsInDependenciesProblems, "no check module");
      const bad = devToolsInDependenciesProblems([
        [
          "sample/package.json",
          JSON.stringify({ dependencies: { [t]: "1.0.0" } }),
        ],
      ]);
      assert.ok(
        bad.some((x) => x.includes("sample/package.json") && x.includes(t)),
      );
      const ok = devToolsInDependenciesProblems([
        [
          "sample/package.json",
          JSON.stringify({ devDependencies: { [t]: "1.0.0" } }),
        ],
      ]);
      assert.deepEqual(ok, []);
    });
  }
});

describe("1210-S12 this repository's packages", () => {
  it("1210-S12 the dev-tools-in-dependencies check passes", () => {
    const check = projectChecks.find(
      (c) => c.name === "dev-tools-in-dependencies",
    );
    assert.ok(check, "no check");
    assert.deepEqual(check.run(ctx), []);
  });
});

describe("1210-S13 the test:factory script", () => {
  it("1210-S13 runs this file, which uses node:test", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    assert.ok(
      pkg.scripts["test:factory"].includes(
        "scripts/checks/deployNoDevTools1210.test.mjs",
      ),
    );
    const own = readFileSync(
      "scripts/checks/deployNoDevTools1210.test.mjs",
      "utf8",
    );
    const importLines = own
      .split("\n")
      .filter((l) => /^import .* from /.test(l));
    assert.ok(importLines.some((l) => l.endsWith('"node:test";')));
    assert.ok(!importLines.some((l) => l.includes("vitest")));
  });
});

describe("1210-S14 the repository after the change", () => {
  it("1210-S14 the old test is gone and the ledger and rules carry the rule", () => {
    assert.equal(
      existsSync("scripts/checks/deployInstall1208.test.mjs"),
      false,
    );
    const ledger = JSON.parse(
      readFileSync("scripts/checks/guardrails.json", "utf8"),
    );
    for (const check of ["deploy-install", "dev-tools-in-dependencies"]) {
      const e = ledger.find((x) => x.check === check);
      assert.ok(e, check);
      assert.ok(e.incident.includes("#1210"));
      assert.ok(
        e.incident.includes("scripts/checks/deployNoDevTools1210.test.mjs"),
      );
    }
    for (const f of ["docs/owner-rules.md", "CLAUDE.md"])
      assert.match(
        readFileSync(f, "utf8"),
        /Never deploy a dev tool with the app/,
      );
  });
});

describe("1210-S15 the server deploy-target tests", () => {
  it("1210-S15 find the build and deploy jobs", () => {
    for (const f of ["1141", "1144"]) {
      const t = readFileSync(
        `packages/server/cloud/cloudflare/deployTarget${f}.test.ts`,
        "utf8",
      );
      assert.match(t, /Cloudflare production build/);
    }
    assert.match(ci, /^ {4}name: Cloudflare production build$/m);
    assert.match(ci, /^ {4}name: Cloudflare production$/m);
    const t = readFileSync(
      "packages/server/cloud/cloudflare/deployTarget1141.test.ts",
      "utf8",
    );
    for (const n of ["1141-S1", "1141-S2", "1141-S3", "1141-S4", "1141-S5"])
      assert.ok(t.includes(`"${n} `), n);
  });
});

describe("1210-S16 the root package.json", () => {
  it("1210-S16 keeps the factory pinned and its scripts", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    const settings = JSON.parse(readFileSync("factory.settings.json", "utf8"));
    assert.equal(
      pkg.devDependencies["@johndowen/software-factory"],
      settings.factoryPackage.version,
    );
    for (const s of ["factory", "check:repo", "dead-code"])
      assert.match(pkg.scripts[s], /factory/);
  });
});

describe("1210-S17 other tests stay green", () => {
  it("1210-S17 workerRoutes1137, factoryReach and portRemoved pass", () => {
    const node = spawnSync(
      process.execPath,
      [
        "--test",
        "scripts/checks/factoryReach.test.mjs",
        "scripts/checks/portRemoved.test.mjs",
      ],
      { encoding: "utf8", timeout: 25000 },
    );
    assert.equal(node.status, 0, node.stdout + node.stderr);
    const vt = spawnSync(
      "pnpm",
      ["exec", "tsx", "--test", "cloud/cloudflare/workerRoutes1137.test.ts"],
      { encoding: "utf8", timeout: 30000, cwd: "packages/server" },
    );
    assert.equal(vt.status, 0, vt.stdout + vt.stderr);
  });
});
