import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deployInstallProblems } from "./deployInstall.mjs";
import { projectChecks } from "./projectLayer.mjs";

const ctx = { read: (f) => readFileSync(f, "utf8") };

const sample = (install, extra = "") => `name: Sample
jobs:
  ship:
    name: Sample deploy
    steps:
      - run: ${install}
${extra}      - run: pnpm exec wrangler deploy --config x.toml
`;

describe("1208-S1 this repository's deploy jobs", () => {
  it("1208-S1 the deploy-install check passes on ci.yml and cloudflare-test.yml", () => {
    const check = projectChecks.find((c) => c.name === "deploy-install");
    expect(check?.run(ctx)).toEqual([]);
  });
  it("1208-S1 the Cloudflare jobs still install the web build and wrangler", () => {
    for (const f of [
      ".github/workflows/ci.yml",
      ".github/workflows/cloudflare-test.yml",
    ]) {
      const text = ctx.read(f);
      expect(text).toContain('--filter "web..." --filter deploy');
    }
    const pkg = JSON.parse(
      readFileSync("packages/deploy/package.json", "utf8"),
    );
    expect(pkg.devDependencies.wrangler).toBe("4.171.1");
  });
  it("1208-S1 the ledger links the rule to its check and test", () => {
    const ledger = JSON.parse(
      readFileSync("scripts/checks/guardrails.json", "utf8"),
    );
    const entry = ledger.find((e) => e.check === "deploy-install");
    expect(entry?.incident).toContain(
      "scripts/checks/deployInstall1208.test.mjs",
    );
  });
});

describe("1208-S2 a sample deploy job", () => {
  it("1208-S2 a plain pnpm install fails and names the file and job", () => {
    const problems = deployInstallProblems([
      ["sample.yml", sample("pnpm install --frozen-lockfile")],
    ]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("sample.yml");
    expect(problems[0]).toContain("Sample deploy");
  });
  it("1208-S2 reading the factory package token fails and names the file and job", () => {
    const problems = deployInstallProblems([
      [
        "sample.yml",
        sample(
          'pnpm install --filter "web..."',
          [
            "        env:",
            "          T: $" + "{{ secrets.FACTORY_PACKAGES_TOKEN }}",
            "",
          ].join("\n"),
        ),
      ],
    ]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("sample.yml");
    expect(problems[0]).toContain("Sample deploy");
  });
});

describe("1208-S3 the deploy install command", () => {
  it("1208-S3 resolves against the lockfile without the factory package", () => {
    const text = ctx.read(".github/workflows/ci.yml");
    const cmd =
      /pnpm install --frozen-lockfile --filter "web\.\.\." --filter deploy/.exec(
        text,
      )?.[0];
    expect(cmd).toBeDefined();
    const r = spawnSync(
      "pnpm",
      [
        "install",
        "--frozen-lockfile",
        "--lockfile-only",
        "--filter",
        "web...",
        "--filter",
        "deploy",
      ],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          FACTORY_READ_TOKEN: "",
          FACTORY_PACKAGES_TOKEN: "",
          NODE_AUTH_TOKEN: "",
        },
        timeout: 40000,
      },
    );
    expect(r.stdout + r.stderr).not.toContain("software-factory");
    expect(r.status).toBe(0);
  });
});
