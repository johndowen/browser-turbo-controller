import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix, relative, resolve } from "node:path";
import { REHEARSAL_RUNNING_ENV } from "../checks/rehearsalCheck.mjs";
import { inFactoryFolder } from "../packageRoot.mjs";

export const MANIFEST_PATH = "scripts/factory/manifest.json";
export const PROJECT_SEAMS = new Set([
  inFactoryFolder("scripts/checks/run.mjs"),
  inFactoryFolder("scripts/checks/runner.test.mjs"),
  inFactoryFolder("scripts/checks/ownerRules.test.mjs"),
]);
const CLEAN_ENV = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
);
export const SOURCE_NOTE = "FACTORY_SOURCE.json";

const IMPORT =
  /(?:^|[\s;}])(?:import|export)\b[^"'`;]*?\bfrom\s*["']([^"']+)["']|^\s*import\s*["']([^"']+)["']|\b(?:import|require)\s*\(\s*["']([^"']+)["']/gm;
const EXTENSIONS = [
  "",
  ".ts",
  ".mjs",
  ".js",
  ".json",
  "/index.ts",
  "/index.mjs",
];

export function factoryFiles(manifest) {
  return Object.entries(manifest.files)
    .filter(([, entry]) => entry.class === "factory")
    .map(([path]) => path)
    .sort();
}

function resolves(target, has) {
  const bare = target.replace(/\.(?:m?js|tsx?)$/, "");
  return [target, ...EXTENSIONS.map((e) => bare + e)].some(has);
}

export function outsideDependencies(files, read) {
  const inside = new Set(files);
  const problems = [];
  for (const path of files) {
    if (!/\.(?:mjs|ts|js)$/.test(path)) continue;
    const source = read(path);
    const specs = [];
    for (const m of source.matchAll(IMPORT)) {
      const before = source.slice(
        source.lastIndexOf("\n", m.index) + 1,
        m.index,
      );
      if (/^[^'"`]*['"`][^'"`]*$/.test(before)) continue;
      const spec = m[1] ?? m[2] ?? m[3];
      if (spec?.startsWith(".")) specs.push(spec);
    }
    for (const spec of specs) {
      const target = posix.normalize(posix.join(posix.dirname(path), spec));
      if (PROJECT_SEAMS.has(path) && /projectLayer/.test(spec)) continue;
      if (!resolves(target, (c) => inside.has(c))) {
        problems.push(
          `${path}: depends on "${spec}", which is outside the factory boundary; move it into the boundary or take it from the project config.`,
        );
      }
    }
  }
  return problems;
}

export const TOOLING_VERSION = "4.23.15";
export const NEUTRAL_BASELINE_PATH = inFactoryFolder(
  "scripts/checks/glossary-baseline.txt",
);
export const NEUTRAL_BASELINE =
  "# Glossary _Avoid_ terms already in the UI when the check was added. A project keeps its own baseline; this neutral one has none.\n";

export const GENERATED_FILES = [
  "README.md",
  "LICENSE",
  "package.json",
  ".github/workflows/tree-ci.yml",
  NEUTRAL_BASELINE_PATH,
];

export const DEFAULT_VERSION = "0.0.0";
export const PACKAGE_NAME = "software-factory";
export const FACTORY_BIN = inFactoryFolder("scripts/factory/factory.mjs");
export const PUBLIC_GUARD =
  "node -e \"if(process.env.npm_config_access==='public'){console.error('refusing to publish the factory with public access: it is a private package');process.exit(1)}\"";

export function packageSettings(settings) {
  const p = settings?.factoryPackage;
  const scope = p?.scope;
  if (typeof scope !== "string" || !/^@[a-z0-9][a-z0-9._-]*$/.test(scope))
    throw new Error(
      "factory.settings.json factoryPackage.scope must be a package scope such as @your-name.",
    );
  const registry = p?.registry;
  if (typeof registry !== "string" || !/^https:\/\/\S+$/.test(registry))
    throw new Error(
      "factory.settings.json factoryPackage.registry must be the registry address, such as https://npm.pkg.github.com.",
    );
  return { scope, registry };
}

export function packageManifest({ tests, files, settings, version }) {
  const { scope, registry } = packageSettings(settings);
  return {
    name: `${scope}/${PACKAGE_NAME}`,
    version: version || DEFAULT_VERSION,
    description: "The software factory, built from its source commit.",
    license: "UNLICENSED",
    publishConfig: { registry, access: "restricted" },
    type: "module",
    bin: { factory: FACTORY_BIN },
    exports: { "./package.json": "./package.json" },
    files: [...files, "LICENSE", "README.md", SOURCE_NOTE],
    engines: { node: ">=22" },
    scripts: {
      test: `tsx --test ${tests.join(" ")}`,
      prepublishOnly: PUBLIC_GUARD,
    },
    devDependencies: { tsx: TOOLING_VERSION },
  };
}

export function generatedFiles({ tests, files = [], settings, version }) {
  return {
    [NEUTRAL_BASELINE_PATH]: NEUTRAL_BASELINE,
    "README.md": `# software-factory

The software factory: the loop, supervisor, gates, prompts, door rule, gardener, generic checks and shared workflows that a project installs at one exact version and configures through its own project config.

This tree is built by the extraction rehearsal from the repository that hosts the factory today (source commit in \`FACTORY_SOURCE.json\`). Do not edit it by hand there; change the factory and rebuild.

## Test

\`npm install\` then \`npm test\`. The tests include the fixture project's ticket run end to end with a fake tracker, agent and GitHub client, so they need no network, tracker or agent.

Licence: proprietary, all rights reserved (see \`LICENSE\`). This is a private product for the owner's own projects; it is not published. Release notes are written for those projects.
`,
    LICENSE: `PROPRIETARY NOTICE

Copyright (c) the owner of this repository. All rights reserved.

This software is private and confidential. It is not licensed for use,
copying, modification, distribution or publication by anyone other than the
owner, except under a written agreement with the owner. No public licence
applies to it.
`,
    "package.json": `${JSON.stringify(packageManifest({ tests, files, settings, version }), null, 2)}\n`,
    ".github/workflows/tree-ci.yml": `name: CI
on:
  push:
    branches: [main]
  pull_request:
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm install
      - name: Factory tests and the fixture project ticket
        run: npm test
`,
  };
}

export function buildTree({
  manifest,
  readFile,
  dest,
  commit,
  settings,
  version,
}) {
  const files = factoryFiles(manifest);
  const extra = generatedFiles({
    tests: testFilesIn(files),
    files,
    settings,
    version,
  });
  for (const [path, body] of Object.entries(extra)) {
    mkdirSync(dirname(join(dest, path)), { recursive: true });
    writeFileSync(join(dest, path), body);
  }
  for (const path of files) {
    const target = join(dest, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, readFile(path));
  }
  writeFileSync(
    join(dest, SOURCE_NOTE),
    `${JSON.stringify({ sourceCommit: commit, files: files.length }, null, 2)}\n`,
  );
  return files;
}

const DEP_ARGS = ["--ignore-scripts", "--offline", "--no-audit", "--no-fund"];

export function installedDir(target, name) {
  return join(target, "node_modules", ...name.split("/"));
}

export function packTree({ tree, dest, run = sh }) {
  const r = run(
    "npm",
    ["pack", tree, "--ignore-scripts", "--pack-destination", dest],
    dest,
  );
  if (r.status !== 0)
    throw new Error(`npm pack failed:\n${r.out.slice(-2000)}`);
  const tgz = readdirSync(dest).find((f) => f.endsWith(".tgz"));
  if (!tgz) throw new Error("npm pack produced no tarball");
  return join(dest, tgz);
}

export function installTarball({ tarball, project, run = sh }) {
  mkdirSync(project, { recursive: true });
  if (!existsSync(join(project, "package.json")))
    writeFileSync(
      join(project, "package.json"),
      '{"name":"fixture-project","private":true}\n',
    );
  const r = run("npm", ["install", ...DEP_ARGS, tarball], project);
  if (r.status !== 0)
    throw new Error(`installing the tarball failed:\n${r.out.slice(-2000)}`);
}

function linkEntries(from, to) {
  mkdirSync(to, { recursive: true });
  for (const e of readdirSync(from)) symlinkSync(join(from, e), join(to, e));
}

export function linkInstalled({ appModules, from, target, name }) {
  mkdirSync(join(target, "node_modules"), { recursive: true });
  for (const e of readdirSync(appModules)) {
    if (e === ".bin") continue;
    const src = join(appModules, e);
    if (e.startsWith("@")) linkEntries(src, join(target, "node_modules", e));
    else symlinkSync(src, join(target, "node_modules", e));
  }
  mkdirSync(join(target, "node_modules/.bin"), { recursive: true });
  if (existsSync(join(appModules, ".bin")))
    linkEntries(join(appModules, ".bin"), join(target, "node_modules/.bin"));
  const dest = installedDir(target, name);
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(installedDir(from, name), dest, { recursive: true });
  symlinkSync(
    join(dest, FACTORY_BIN),
    join(target, "node_modules/.bin/factory"),
  );
}

export function readsOutside(pkgDir, files) {
  const root = resolve(pkgDir);
  const found = [];
  const url = /new URL\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url/g;
  for (const f of files) {
    if (!/\.(?:mjs|ts|js)$/.test(f)) continue;
    const abs = join(root, f);
    const text = readFileSync(abs, "utf8");
    const refs = [
      ...[...text.matchAll(IMPORT)].map((m) => m[1] ?? m[2] ?? m[3]),
      ...[...text.matchAll(url)].map((m) => m[1]),
    ].filter((r) => r?.startsWith("."));
    for (const ref of refs) {
      const rel = relative(root, resolve(dirname(abs), ref));
      if (rel.startsWith(".."))
        found.push(`${f}: reads "${ref}", outside the installed package`);
    }
  }
  return found;
}

export function testFilesIn(files) {
  return files.filter((f) => /\.test\.(?:mjs|ts)$/.test(f));
}

function sh(cmd, args, cwd) {
  const r = spawnSync(cmd, args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, [REHEARSAL_RUNNING_ENV]: "1" },
  });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

export function rehearse({
  root = process.cwd(),
  out = console.log,
  run = sh,
  runTests = (cwd, tests) => {
    const usesVitest = (t) => /from "vitest"/.test(readFileSync(t, "utf8"));
    const node = sh(
      join(root, "node_modules/.bin/tsx"),
      ["--test", ...tests.filter((t) => !usesVitest(t))],
      cwd,
    );
    const vitest = tests.filter(usesVitest);
    if (node.status !== 0 || !vitest.length) return node;
    return sh(
      join(root, "node_modules/.bin/vitest"),
      ["run", "--root", cwd, ...vitest],
      cwd,
    );
  },
} = {}) {
  const manifest = JSON.parse(readFileSync(join(root, MANIFEST_PATH), "utf8"));
  const readFile = (p) => readFileSync(join(root, p));
  const files = factoryFiles(manifest);
  const outside = outsideDependencies(files, (p) => readFile(p).toString());
  if (outside.length) return { ok: false, error: outside.join("\n") };
  const settings = JSON.parse(
    readFileSync(join(root, "factory.settings.json"), "utf8"),
  );
  try {
    packageSettings(settings);
  } catch (error) {
    return { ok: false, error: error.message };
  }
  const commit = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
    env: CLEAN_ENV,
  }).trim();
  const work = mkdtempSync(join(tmpdir(), "factory-rehearsal-"));
  const tree = join(work, "factory");
  buildTree({
    manifest,
    readFile,
    dest: tree,
    commit,
    settings,
    version: process.env.FACTORY_VERSION,
  });
  out(`built ${files.length} files at ${tree} from ${commit}`);
  const own = new Set(files);
  const app = join(work, "app");
  const kept = execFileSync("git", ["ls-files"], {
    cwd: root,
    encoding: "utf8",
    env: CLEAN_ENV,
  })
    .split("\n")
    .filter((p) => p && !own.has(p));
  const workflows = [...own].filter((p) => p.startsWith(".github/workflows/"));
  for (const path of [...kept, ...workflows]) {
    mkdirSync(dirname(join(app, path)), { recursive: true });
    cpSync(join(root, path), join(app, path));
  }
  const name = `${packageSettings(settings).scope}/${PACKAGE_NAME}`;
  const fixture = join(work, "fixture");
  let tarball;
  try {
    tarball = packTree({ tree, dest: work, run });
    out(`packed ${tarball}`);
    installTarball({ tarball, project: fixture, run });
    linkInstalled({
      appModules: join(root, "node_modules"),
      from: fixture,
      target: app,
      name,
    });
  } catch (error) {
    return { ok: false, error: error.message };
  }
  if (existsSync(join(app, "factory")))
    return { ok: false, error: "the app copy still has a factory/ folder" };
  const installed = installedDir(app, name);
  const outsideReads = readsOutside(installed, files);
  if (outsideReads.length) return { ok: false, error: outsideReads.join("\n") };
  for (const cwd of [fixture, app]) {
    const bin = run(join(cwd, "node_modules/.bin/factory"), [], cwd);
    if (!/usage: factory/.test(bin.out))
      return {
        ok: false,
        error: `the factory command does not run from node_modules:\n${bin.out.slice(-1000)}`,
      };
  }
  out(`the factory command runs from ${relative(work, installed)}`);
  const suite = join(work, "suite");
  execFileSync("git", ["clone", "-q", root, suite], { env: CLEAN_ENV });
  for (const path of [...kept, ...files]) {
    const from = files.includes(path) ? tree : root;
    mkdirSync(dirname(join(suite, path)), { recursive: true });
    cpSync(join(from, path), join(suite, path));
  }
  symlinkSync(join(root, "node_modules"), join(suite, "node_modules"));
  const tests = testFilesIn(files);
  const res = runTests(
    suite,
    tests.map((t) => join(suite, t)),
  );
  if (res.status !== 0)
    return {
      ok: false,
      error: `the built tree fails its own tests:\n${res.out.slice(-3000)}`,
    };
  out(
    `the factory command runs from the tarball in the app and the fixture project; the built tree passes ${tests.length} test files`,
  );
  return { ok: true, tree, app, fixture, suite, tarball, work };
}

if (process.argv[1]?.endsWith("rehearse.mjs")) {
  const result = rehearse();
  if (!result.ok) {
    console.error(result.error);
    process.exit(1);
  }
}
