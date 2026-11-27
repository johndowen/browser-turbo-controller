import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { FIXTURE_PROJECT } from "../factory/tree-test.mjs";
import { FACTORY_WORKFLOWS } from "./workflowText.mjs";

const wf = (name) => readFileSync(`.github/workflows/${name}`, "utf8");
const runLines = (yml) =>
  yml.split("\n").filter((l) => /^\s*(- )?run:|^ {10}\S/.test(l));
const installBlock = (yml) => {
  const m = yml.match(
    /- name: Install the factory\n[\s\S]*?run: \|\n((?: {10}.*\n)+)/,
  );
  assert.ok(m, "no Install the factory step");
  return m[1].replace(/^ {10}/gm, "");
};
const settings = JSON.parse(readFileSync("factory.settings.json", "utf8"));

describe("reusable workflows run the factory from where the package is installed", () => {
  it("no run step in a reusable workflow, and no project command, names a factory script by a project-relative path", () => {
    const texts = [
      ...[...FACTORY_WORKFLOWS, "deploy.yml"].map((n) => [n, wf(n)]),
      ["ci.yml", wf("ci.yml")],
      ["factory.settings.json", JSON.stringify(settings.ci.commands)],
    ];
    for (const [name, text] of texts)
      assert.ok(
        !/(?<![\w$}"/.-])\.?\/?factory\/scripts\//.test(text),
        `${name} names a project-relative factory path`,
      );
    for (const [name, text] of texts.slice(0, -1))
      for (const line of runLines(text))
        if (/factory\/scripts/.test(line))
          assert.match(line, /\$FACTORY_DIR\/scripts|\$GITHUB_WORKSPACE/, name);
  });

  it("every job that runs a factory script installs the factory first, with the same step", () => {
    const blocks = new Set();
    for (const name of [...FACTORY_WORKFLOWS, "deploy.yml", "ci.yml"]) {
      const yml = wf(name);
      if (!/FACTORY_DIR/.test(yml)) continue;
      blocks.add(installBlock(yml.replace(/\$\{\{ inputs\.config \}\}/g, "X")));
    }
    assert.ok(blocks.size <= 2, "the install step must be one derivation");
  });

  it("the scripts run from an installed package with a caller repository that has no factory folder", () => {
    const root = mkdtempSync(join(tmpdir(), "standalone-"));
    const pkg = join(root, "node_modules/@owner/software-factory");
    mkdirSync(pkg, { recursive: true });
    cpSync("factory", join(pkg, "factory"), { recursive: true });
    const caller = join(root, "caller");
    mkdirSync(caller);
    cpSync(
      join(FIXTURE_PROJECT, "factory.settings.json"),
      join(caller, "factory.settings.json"),
    );
    assert.ok(!readdirSync(caller).includes("factory"));
    const env = { ...process.env, FACTORY_DIR: join(pkg, "factory") };
    const run = (script, ...args) =>
      spawnSync("node", [join(env.FACTORY_DIR, "scripts", script), ...args], {
        cwd: caller,
        env,
        encoding: "utf8",
      });
    const out = run("ci/config.mjs", "outputs", "factory.settings.json");
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /^nodeVersion=22$/m);
    const gate = run("ci/scope.mjs", "gate", "false", "false");
    assert.equal(gate.status, 1, "an empty result set fails the gate");
  });

  it("package manager, install and browser setup come from the config, and the fixture project (npm) passes through", () => {
    const fixture = JSON.parse(
      readFileSync(join(FIXTURE_PROJECT, "factory.settings.json"), "utf8"),
    );
    assert.equal(fixture.ci.packageManager, "npm");
    const dir = mkdtempSync(join(tmpdir(), "pm-"));
    const file = join(dir, "factory.settings.json");
    writeFileSync(file, JSON.stringify(fixture));
    const out = spawnSync(
      "node",
      ["factory/scripts/ci/config.mjs", "outputs", file],
      { encoding: "utf8" },
    );
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /^cache=npm$/m);
    assert.match(out.stdout, /"exec":"npx"/);
    const bad = { ...fixture, ci: { ...fixture.ci, packageManager: "make" } };
    writeFileSync(file, JSON.stringify(bad));
    const r = spawnSync(
      "node",
      ["factory/scripts/ci/config.mjs", "outputs", file],
      { encoding: "utf8" },
    );
    assert.equal(r.status, 1);
    assert.match(r.stderr, /ci\.packageManager must be one of/);
    for (const name of FACTORY_WORKFLOWS) {
      const yml = wf(name);
      assert.doesNotMatch(yml, /cache: pnpm|pnpm exec|run: pnpm/, name);
      for (const m of yml.matchAll(/uses: pnpm\/action-setup@v6\n(.*)/g))
        assert.match(m[1], /packageManager == 'pnpm'/, name);
    }
  });

  it("a missing package-registry credential fails with one line naming the secret", () => {
    const dir = mkdtempSync(join(tmpdir(), "token-"));
    writeFileSync(
      join(dir, "factory.settings.json"),
      JSON.stringify({
        factoryPackage: {
          scope: "@owner",
          registry: "https://npm.pkg.github.com",
          version: "1.2.3",
        },
      }),
    );
    const r = spawnSync(
      "bash",
      ["-e", "-c", installBlock(wf("factory-ci.yml"))],
      {
        cwd: dir,
        encoding: "utf8",
        env: {
          PATH: process.env.PATH,
          FACTORY_CONFIG: "factory.settings.json",
          FACTORY_PACKAGES_TOKEN: "",
          GITHUB_ENV: join(dir, "env"),
          GITHUB_WORKSPACE: dir,
          RUNNER_TEMP: dir,
        },
      },
    );
    assert.equal(r.status, 1);
    const lines = (r.stdout + r.stderr).trim().split("\n");
    assert.equal(lines.length, 1);
    assert.match(lines[0], /FACTORY_PACKAGES_TOKEN/);
  });
});
