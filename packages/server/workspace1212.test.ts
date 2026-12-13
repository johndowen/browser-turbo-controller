import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { WORLD_TEST_TIMEOUT_MS } from "../../scripts/checks/worldTestTimeout.mjs";

const server = import.meta.dirname;
const repo = join(server, "../..");
const readJson = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.name === "node_modules"
      ? []
      : e.isDirectory()
        ? walk(join(dir, e.name))
        : [join(dir, e.name)],
  );

const runtimeImports = (): Set<string> => {
  const found = new Set<string>();
  const files = [...walk(join(server, "api")), ...walk(join(server, "cloud"))];
  for (const f of files) {
    if (!f.endsWith(".ts") || f.endsWith(".test.ts")) continue;
    for (const m of readFileSync(f, "utf8").matchAll(
      /^(?:import|export)\s(?!type\b)[^"']*?from\s+"([^".][^"]*)"/gm,
    )) {
      const spec = m[1] ?? "";
      if (spec.startsWith("node:")) continue;
      found.add(
        spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec,
      );
    }
  }
  return found;
};

describe("1212-S1 the server is a workspace package", () => {
  it("1212-S1 the server is the private workspace package packages/server and no api/ or cloud/ source is left at the root", () => {
    const pkg = readJson(join(server, "package.json"));
    assert.equal(pkg.name, "server");
    assert.equal(pkg.private, true);
    assert.ok(
      !lstatSync(join(repo, "api"), { throwIfNoEntry: false })?.isDirectory(),
    );
    assert.equal(existsSync(join(repo, "cloud")), false);
    const deps = Object.keys(pkg.dependencies ?? {});
    for (const name of runtimeImports()) assert.ok(deps.includes(name), name);
    assert.ok(deps.includes("@clerk/backend"));
    assert.ok(deps.includes("@neondatabase/serverless"));
  });
});

describe("1212-S2 the root holds only repo tooling", () => {
  it("1212-S2 the root package is private, has no dependencies and no server runtime packages", () => {
    const root = readJson(join(repo, "package.json"));
    assert.equal(root.private, true);
    assert.equal(root.dependencies, undefined);
    const dev = Object.keys(root.devDependencies);
    for (const name of [
      "@clerk/backend",
      "@neondatabase/serverless",
      "@vercel/blob",
      "@vercel/functions",
    ])
      assert.ok(!dev.includes(name), name);
    for (const name of [
      "@johndowen/software-factory",
      "@biomejs/biome",
      "knip",
      "lefthook",
      "@playwright/test",
      "tsx",
      "@types/node",
    ])
      assert.ok(dev.includes(name), name);
  });
});

describe("1212-S3 the moved Worker bundles", () => {
  it("1212-S3 the wrangler config points at the built web app and the Worker bundles in a dry run", () => {
    const config = join(server, "cloud/cloudflare/wrangler.toml");
    const toml = readFileSync(config, "utf8");
    const dir = /^directory\s*=\s*"([^"]+)"/m.exec(toml)?.[1] ?? "";
    assert.equal(
      join(server, "cloud/cloudflare", dir),
      join(repo, "packages/web/dist"),
    );
    assert.ok(existsSync(join(server, "cloud/cloudflare/worker.ts")));
    const bin = join(repo, "packages/deploy/node_modules/.bin/wrangler");
    if (!existsSync(bin)) return;
    const r = spawnSync(
      bin,
      [
        "deploy",
        "--dry-run",
        "--outdir",
        join(repo, "node_modules/.dry-run"),
        "--config",
        config,
      ],
      {
        cwd: join(repo, "packages/deploy"),
        encoding: "utf8",
        timeout: WORLD_TEST_TIMEOUT_MS,
      },
    );
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });
});

describe("1212-S5 the server package lists its packages and scripts", () => {
  it("1212-S5 dependencies, devDependencies and scripts are split, and root scripts name no server files", () => {
    const pkg = readJson(join(server, "package.json"));
    assert.equal(pkg.dependencies["@turbo/core"], "workspace:*");
    assert.ok(pkg.dependencies["@vercel/functions"]);
    for (const name of ["typescript", "@electric-sql/pglite", "@vercel/node"])
      assert.ok(pkg.devDependencies[name], name);
    assert.match(pkg.scripts.test, /tsx --test/);
    assert.match(pkg.scripts.typecheck, /tsc/);
    const root = readJson(join(repo, "package.json"));
    assert.ok(root.devDependencies["playwright-core"]);
    for (const s of ["test:api", "typecheck:api", "test:factory"])
      assert.doesNotMatch(root.scripts[s], /\b(?:api|cloud)\//, s);
  });
});

describe("1212-S6 knip", () => {
  it("1212-S6 packages/server is its own knip workspace with no ignore", () => {
    const knip = readJson(join(repo, "knip.json"));
    const ws = knip.workspaces["packages/server"];
    assert.ok(ws);
    assert.equal(ws.ignoreDependencies, undefined);
    assert.equal(ws.ignore, undefined);
    assert.deepEqual(knip.ignoreIssues, {});
    for (const k of ["entry", "project"])
      for (const g of knip.workspaces["."][k])
        assert.doesNotMatch(g, /^(?:api|cloud)\//);
  });
});

describe("1212-S4 the moved tests", () => {
  it("1212-S4 every moved server test file exists at its new path", () => {
    const moved = [
      ...[
        "account",
        "accountFitness1093",
        "coreBoundary",
        "functionCount1109",
        "me",
        "migrateOldTables1132",
        "plans",
        "projectedWeek1049",
        "recordsChanges",
        "recordsSync",
        "rideFileStore1073",
        "rideRecords",
        "rideRecordsBackfill1058",
        "rideRecordsSameSummary",
        "rideSummary",
        "rides",
        "settingRecordsPglite1182",
        "settings",
        "startingFitness1169",
        "storageUnavailable1069",
        "tokenCrypto",
        "workouts",
      ].map((n) => `api/_lib/${n}.test.ts`),
      ...[
        "deployTarget1141",
        "deployTarget1144",
        "handshakeKept1139",
        "worker",
        "workerJobs1139",
        "workerKept1139",
        "workerRoutes1137",
      ].map((n) => `cloud/cloudflare/${n}.test.ts`),
    ];
    const present = walk(server)
      .filter((f) => f.endsWith(".test.ts"))
      .map((f) => f.slice(server.length + 1))
      .filter((f) => f !== "workspace1212.test.ts")
      .sort();
    assert.deepEqual(present, [...moved].sort());
  });
});
