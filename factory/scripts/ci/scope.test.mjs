import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { assertNeutralFile } from "../checks/neutralTest.mjs";
import { FIXTURE_PROJECT } from "../factory/tree-test.mjs";
import { doorOfFiles } from "./door.mjs";
import {
  APP_JOBS,
  expectedJobs,
  FACTORY_JOBS,
  gateProblems,
  gateScope,
  scopeOfFiles,
} from "./scope.mjs";
import { pipelineText } from "./workflowText.mjs";

const ci = pipelineText();

function inProject(scopeConfig, fn) {
  const here = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), "scope-"));
  writeFileSync(
    join(dir, "factory.settings.json"),
    JSON.stringify({ scope: scopeConfig }),
  );
  process.chdir(dir);
  try {
    return fn();
  } finally {
    process.chdir(here);
  }
}

const all = (scope, result) =>
  Object.fromEntries(
    [
      "typecheck",
      "test",
      "build",
      "lint",
      "dead-code",
      "browser",
      "browser-shard",
      "audit",
      "secrets",
    ].map((j) => [j, expectedJobs(scope).includes(j) ? result : "skipped"]),
  );

describe("scope of a change", () => {
  it("factory-only paths skip the browser shards and the deploy; app-only paths skip the factory tests", () => {
    const f = scopeOfFiles([
      "factory/.sandcastle/loop.ts",
      "factory/scripts/factory/ship.mjs",
    ]);
    assert.deepEqual(f, { factory: true, app: false, browser: false });
    for (const j of APP_JOBS) assert.ok(!expectedJobs(f).includes(j));
    const a = scopeOfFiles(["src/ui/src/App.tsx"]);
    assert.deepEqual(a, { factory: false, app: true, browser: false });
    for (const j of FACTORY_JOBS) assert.ok(!expectedJobs(a).includes(j));
  });

  it("a change touching both, or a shared file, or an unknown diff runs everything", () => {
    const both = { factory: true, app: true, browser: false };
    assert.deepEqual(
      scopeOfFiles(["factory/.sandcastle/loop.ts", "src/ui/a.ts"]),
      both,
    );
    for (const f of [
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      ".github/workflows/ci.yml",
    ])
      assert.deepEqual({ ...scopeOfFiles([f]), browser: false }, both);
    assert.deepEqual(scopeOfFiles(null), { ...both, browser: true });
  });

  it("the workflow gates jobs on the scope outputs and the deploy on the app", () => {
    assert.match(ci, /test:[\s\S]*?needs\.scope\.outputs\.app/);
    assert.match(ci, /repo-checks:[\s\S]*?needs\.scope\.outputs\.factory/);
    assert.match(ci, /deploy:[\s\S]*?needs\.scope\.outputs\.app == 'true'/);
  });
});

describe("browser scope comes from the project config", () => {
  const config = {
    browserPaths: ["ui/", "checks-ui/", "app.lock"],
    factoryPaths: ["tools/"],
  };
  const browser = (files, c = config) =>
    inProject(c, () => scopeOfFiles(files).browser);

  it("factory, documentation and check files skip the browser shards; ui, e2e and lockfile paths run them", () => {
    assert.equal(
      browser(["factory/a.mjs", "scripts/checks/x.mjs", "tools/y"]),
      false,
    );
    assert.equal(browser(["README.md"]), false);
    for (const f of ["ui/a.tsx", "checks-ui/a.spec.ts", "app.lock"])
      assert.equal(browser([f]), true);
    assert.equal(browser(["factory/a.mjs", "ui/a.tsx"]), true);
    inProject(config, () => {
      assert.ok(
        !expectedJobs(scopeOfFiles(["README.md"])).includes("browser-shard"),
      );
      assert.ok(expectedJobs(scopeOfFiles(["ui/a"])).includes("browser-shard"));
    });
  });

  it("a file matching no known path runs the browser tests only if the project config says so", () => {
    assert.equal(browser(["mystery/file.ts"]), false);
    assert.equal(
      browser(["mystery/file.ts"], { ...config, unmatchedRunsBrowser: true }),
      true,
    );
    assert.equal(
      browser(["tools/y"], { ...config, unmatchedRunsBrowser: true }),
      false,
    );
  });

  it("another project's own paths decide it", () => {
    assert.equal(browser(["ui/a"], { browserPaths: ["site/"] }), false);
    assert.equal(browser(["site/a"], { browserPaths: ["site/"] }), true);
  });

  it("the workflow gates the browser jobs on the browser output and the gate still always runs", () => {
    assert.match(ci, /browser-shard:[\s\S]*?needs\.scope\.outputs\.browser/);
    assert.match(ci, /browser:[\s\S]*?needs\.scope\.outputs\.browser/);
  });
});

describe("All checks passed", () => {
  it("a missing or empty browser value follows the app value", () => {
    assert.equal(gateScope(["true", "false"]).browser, true);
    assert.equal(gateScope(["true", "false", ""]).browser, true);
    assert.equal(gateScope(["false", "true", ""]).browser, false);
    assert.equal(gateScope(["true", "true", "false"]).browser, false);
  });

  it("is the always-run gate and passes when every expected job succeeded", () => {
    assert.match(ci, /gate:[\s\S]*?if: \$\{\{ always\(\) \}\}/);
    const s = { factory: true, app: false, browser: false };
    assert.deepEqual(gateProblems(s, all(s, "success")), []);
  });

  it("fails when a check that should have run was skipped or failed", () => {
    const s = { factory: false, app: true, browser: true };
    const r = all(s, "success");
    r["browser-shard"] = "skipped";
    assert.match(gateProblems(s, r).join("\n"), /browser-shard.*skipped/);
    r["browser-shard"] = "failure";
    assert.equal(gateProblems(s, r).length, 1);
  });
});

describe("All checks passed when the scope job fails", () => {
  it("fails instead of treating the skipped jobs as untouched", () => {
    const s = { factory: false, app: false };
    const r = { ...all(s, "success"), scope: "failure" };
    assert.match(gateProblems(s, r).join("\n"), /scope.*failure/);
  });
});

describe("door rule", () => {
  it("is unchanged: deploy.yml is one-way, ci.yml and scope.mjs are two-way", () => {
    assert.equal(doorOfFiles([".github/workflows/deploy.yml"]).door, "one-way");
    assert.equal(
      doorOfFiles([".github/workflows/ci.yml", "factory/scripts/ci/scope.mjs"])
        .door,
      "two-way",
    );
  });
});

describe("factory knowledge of the app", () => {
  it("this test file names nothing that belongs to the project it runs in", () => {
    assertNeutralFile(import.meta.url);
  });
});

it("stands alone: the tree tests run against a shipped fixture project", () => {
  assert.equal(FIXTURE_PROJECT, "factory/fixture-project");
});
