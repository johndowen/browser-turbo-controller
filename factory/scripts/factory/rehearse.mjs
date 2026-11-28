import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { builtinModules } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, posix, relative, resolve } from "node:path";
import { footprintProblems, repoFootprint } from "../checks/footprint.mjs";
import { REHEARSAL_RUNNING_ENV } from "../checks/rehearsalCheck.mjs";
import { inFactoryFolder } from "../packageRoot.mjs";

export const MANIFEST_PATH = "scripts/factory/manifest.json";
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
      if (!resolves(target, (c) => inside.has(c))) {
        problems.push(
          `${path}: depends on "${spec}", which is outside the factory boundary; move it into the boundary or take it from the project config.`,
        );
      }
    }
  }
  return problems;
}

function codeSpecifiers(source) {
  const specs = [];
  for (const m of source.matchAll(IMPORT)) {
    const before = source.slice(source.lastIndexOf("\n", m.index) + 1, m.index);
    if (/^[^'"`]*['"`][^'"`]*$/.test(before)) continue;
    const spec = m[1] ?? m[2] ?? m[3];
    if (spec) specs.push(spec);
  }
  return specs;
}

const NODE_BUILTINS = new Set(builtinModules);

export function packageNameOf(spec) {
  const parts = spec.split("/");
  return spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

export function bareModules(files, read) {
  const names = new Set();
  for (const path of files) {
    if (!/\.(?:mjs|ts|js)$/.test(path)) continue;
    for (const spec of codeSpecifiers(read(path))) {
      if (spec.startsWith(".") || spec.startsWith("node:")) continue;
      const name = packageNameOf(spec);
      if (!NODE_BUILTINS.has(name)) names.add(name);
    }
  }
  return [...names].sort();
}

export function runtimeDependencies(files, read, modulesDir) {
  const deps = {};
  for (const name of bareModules(files, read)) {
    const manifest = join(modulesDir, ...name.split("/"), "package.json");
    if (!existsSync(manifest))
      throw new Error(
        `the shipped files import "${name}", which is not installed here, so its version cannot be declared.`,
      );
    deps[name] = JSON.parse(readFileSync(manifest, "utf8")).version;
  }
  return deps;
}

function findInstalled(from, name) {
  for (let dir = from; ; dir = dirname(dir)) {
    const hit = join(dir, "node_modules", ...name.split("/"));
    if (existsSync(join(hit, "package.json"))) return realpathSync(hit);
    if (dirname(dir) === dir) return undefined;
  }
}

export function vendorDependencies({ names, modulesDir, tree }) {
  const done = new Set();
  const visit = (name, real) => {
    if (done.has(name)) return;
    done.add(name);
    const dest = join(tree, "node_modules", ...name.split("/"));
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(real, dest, {
      recursive: true,
      dereference: true,
      filter: (src) => !/(?:^|[\\/])node_modules$/.test(src),
    });
    const pkg = JSON.parse(readFileSync(join(real, "package.json"), "utf8"));
    for (const dep of Object.keys(pkg.dependencies ?? {})) {
      const found = findInstalled(real, dep);
      if (!found)
        throw new Error(`${name} needs "${dep}", which is not installed.`);
      visit(dep, found);
    }
  };
  for (const name of names) {
    const real = findInstalled(dirname(modulesDir), name);
    if (!real) throw new Error(`"${name}" is not installed.`);
    visit(name, real);
  }
  return [...done].sort();
}

export const TOOLING_VERSION = "4.23.15";
export const DEAD_CODE_TOOL_VERSION = "6.45.1";
export const NEUTRAL_BASELINE_PATH = inFactoryFolder(
  "scripts/checks/glossary-baseline.txt",
);
export const NEUTRAL_BASELINE =
  "# Glossary _Avoid_ terms already in the UI when the check was added. A project keeps its own baseline; this neutral one has none.\n";

export const README_NOTE =
  "> This tree is generated from the source repository at the commit recorded in `FACTORY_SOURCE.json`. Edits made here are overwritten by the next refresh; until the cut-over (#836) changes go through the source repository.";

export const TREE_CI = ".github/workflows/tree-ci.yml";
export const GITLEAKS_VERSION = "8.28.0";
export const TREE_GITIGNORE = `node_modules/
dist/
build/
coverage/
.env
.env.*
!.env.example
*.env.local
`;
export const TREE_ALLOWLIST = [
  {
    path: inFactoryFolder(".sandcastle/notify.test.ts"),
    rule: "generic-api-key",
    line: 83,
    reason:
      "Made-up token in the notification test, proving secrets are redacted. Not a real secret.",
  },
];
export const treeGitleaksIgnore = (allow = TREE_ALLOWLIST) =>
  allow.map((a) => `# ${a.reason}\n${a.path}:${a.rule}:${a.line}\n`).join("\n");

export const GENERATED_FILES = [
  "README.md",
  "LICENSE",
  "package.json",
  ".gitignore",
  ".gitleaksignore",
  TREE_CI,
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

export const PACKAGE_EXPORTS = {
  "./cli": `./${FACTORY_BIN}`,
  "./config": `./${inFactoryFolder("scripts/config/projectConfig.mjs")}`,
  "./package-root": `./${inFactoryFolder("scripts/packageRoot.mjs")}`,
  "./package.json": "./package.json",
};

export function packageManifest({
  tests,
  files,
  settings,
  version,
  dependencies = {},
}) {
  const { scope, registry } = packageSettings(settings);
  return {
    name: `${scope}/${PACKAGE_NAME}`,
    version: version || DEFAULT_VERSION,
    description: "The software factory, built from its source commit.",
    license: "UNLICENSED",
    publishConfig: { registry, access: "restricted" },
    type: "module",
    bin: { factory: FACTORY_BIN },
    exports: PACKAGE_EXPORTS,
    files: [...files, "LICENSE", "README.md", SOURCE_NOTE],
    engines: { node: ">=22" },
    scripts: {
      test: `node ${inFactoryFolder("scripts/factory/tree-test.mjs")} ${tests.join(" ")}`,
      prepublishOnly: PUBLIC_GUARD,
    },
    ...(Object.keys(dependencies).length
      ? { dependencies, bundleDependencies: Object.keys(dependencies) }
      : {}),
    devDependencies: {
      tsx: TOOLING_VERSION,
      knip: DEAD_CODE_TOOL_VERSION,
    },
  };
}

export function generatedFiles({
  tests,
  files = [],
  settings,
  version,
  dependencies,
}) {
  return {
    [NEUTRAL_BASELINE_PATH]: NEUTRAL_BASELINE,
    ".gitignore": TREE_GITIGNORE,
    ".gitleaksignore": treeGitleaksIgnore(
      TREE_ALLOWLIST.filter((a) => files.includes(a.path)),
    ),
    "README.md": `# software-factory

${README_NOTE}

The software factory: the loop, supervisor, gates, prompts, door rule, gardener, generic checks and shared workflows that a project installs at one exact version and configures through its own project config.

This tree is built by the extraction rehearsal from the repository that hosts the factory today (source commit in \`FACTORY_SOURCE.json\`). Do not edit it by hand there; change the factory and rebuild.

## Dependencies and the patched sandbox library

The package declares every module its files import as a dependency, and bundles them (\`bundleDependencies\`), so installing it needs no registry for them. The sandbox library the loop uses is delivered patched: the build copies the already-patched library, with its own dependencies, from the project that builds the tree into the package, so the patch is in effect wherever the package is installed and no consumer has to configure pnpm to apply it. To update it, change the library version and the patch in the building project, reinstall there so the patch applies, and rebuild; the rehearsal fails if an entry point does not resolve or the patch is missing.

The package \`exports\` are \`./cli\`, \`./config\`, \`./package-root\` and \`./package.json\`; nothing else is public.

## Test

\`npm install\` then \`npm test\`. The tests run in a throw-away project made of this tree and its fixture project (\`factory/fixture-project\`), so none reads a file the tree does not ship. They include the fixture project's ticket run end to end with a fake tracker, agent and GitHub client, so they need no network, tracker or agent.

Licence: proprietary, all rights reserved (see \`LICENSE\`). This is a private product for the owner's own projects; it is not published. Release notes are written for those projects.
`,
    LICENSE: `PROPRIETARY NOTICE

Copyright (c) the owner of this repository. All rights reserved.

This software is private and confidential. It is not licensed for use,
copying, modification, distribution or publication by anyone other than the
owner, except under a written agreement with the owner. No public licence
applies to it.
`,
    "package.json": `${JSON.stringify(packageManifest({ tests, files, settings, version, dependencies }), null, 2)}\n`,
    [TREE_CI]: `name: CI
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
  secrets:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Secret scan
        run: |
          curl -sSfL "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz" | tar -xz gitleaks
          ./gitleaks detect --no-git --source . --redact
        env:
          GITLEAKS_VERSION: ${GITLEAKS_VERSION}
`,
  };
}

export function workflowProblems(tree) {
  const dir = join(tree, ".github/workflows");
  if (!existsSync(dir)) return [];
  const problems = [];
  for (const f of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n))) {
    const rel = `.github/workflows/${f}`;
    const text = readFileSync(join(dir, f), "utf8");
    if (rel !== TREE_CI && !/^\s{2}workflow_call:/m.test(text))
      problems.push(
        `${rel}: a workflow in the tree must be the tree's own CI or callable by projects only (workflow_call).`,
      );
    for (const m of text.matchAll(/\.github\/workflows\/[\w.-]+\.ya?ml/g))
      if (!existsSync(join(tree, m[0])))
        problems.push(`${rel}: refers to ${m[0]}, which is not in the tree.`);
  }
  return problems;
}

export function gitignoreProblems(tree) {
  const path = join(tree, ".gitignore");
  if (!existsSync(path))
    return [".gitignore: the tree has no root .gitignore."];
  const lines = readFileSync(path, "utf8").split("\n");
  return [
    ["node_modules/", "installed dependencies"],
    ["dist/", "build output"],
    [".env", "local environment files"],
  ]
    .filter(([l]) => !lines.includes(l))
    .map(([l, w]) => `.gitignore: does not ignore ${w} (${l}).`);
}

function walk(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === ".git") return [];
    if (e.isDirectory()) return walk(join(dir, e.name), base);
    return [relative(base, join(dir, e.name)).split("\\").join("/")];
  });
}

export function trackedProblems(tree, run = sh) {
  const built = walk(tree).sort();
  try {
    for (const args of [
      ["init", "-q"],
      ["add", "-A"],
    ]) {
      const r = run("git", args, tree);
      if (r.status !== 0)
        return [`git ${args[0]} failed in the tree:\n${r.out}`];
    }
    const staged = run("git", ["ls-files", "-z"], tree)
      .out.split("\0")
      .filter(Boolean)
      .sort();
    return [
      ...built
        .filter((p) => !staged.includes(p))
        .map(
          (p) =>
            `${p}: built but missing from git add -A (ignored by the tree's .gitignore).`,
        ),
      ...staged
        .filter((p) => !built.includes(p))
        .map((p) => `${p}: staged but not a built file.`),
    ];
  } finally {
    rmSync(join(tree, ".git"), { recursive: true, force: true });
  }
}

export function readmeProblems(tree) {
  const path = join(tree, "README.md");
  const head = existsSync(path)
    ? readFileSync(path, "utf8").split("\n").slice(0, 4).join("\n")
    : "";
  return head.includes(README_NOTE)
    ? []
    : [
        "README.md: the first lines must say the tree is generated from the source commit and that edits are overwritten.",
      ];
}

export function allowlistProblems(tree) {
  const path = join(tree, ".gitleaksignore");
  if (!existsSync(path)) return [];
  const lines = readFileSync(path, "utf8").split("\n");
  const problems = [];
  lines.forEach((line, i) => {
    if (!line.trim() || line.startsWith("#")) return;
    const file = line.split(":")[0];
    if (/^[0-9a-f]{40}:/.test(line))
      problems.push(`.gitleaksignore: "${line}" names a commit.`);
    else if (!existsSync(join(tree, file)))
      problems.push(`.gitleaksignore: "${file}" is not a file in the tree.`);
    if (!lines[i - 1]?.startsWith("# "))
      problems.push(`.gitleaksignore: "${line}" has no one-line reason.`);
  });
  return problems;
}

export function secretScan(tree, run = sh) {
  const r = run(
    "gitleaks",
    ["detect", "--no-git", "--source", ".", "--redact", "--no-banner"],
    tree,
  );
  return r.status === 0
    ? []
    : [`gitleaks reports a finding in the built tree:\n${r.out.slice(-1500)}`];
}

export function treeProblems(tree, run = sh) {
  const ci = existsSync(join(tree, TREE_CI))
    ? readFileSync(join(tree, TREE_CI), "utf8")
    : "";
  return [
    ...workflowProblems(tree),
    ...gitignoreProblems(tree),
    ...trackedProblems(tree, run),
    ...readmeProblems(tree),
    ...allowlistProblems(tree),
    ...(/gitleaks/.test(ci)
      ? []
      : [`${TREE_CI}: does not run the secret scan.`]),
    ...secretScan(tree, run),
  ];
}

export function builtTreeFootprintProblems({ tree, manifest, settings }) {
  const paths = [...factoryFiles({ files: manifest }), ...GENERATED_FILES];
  return footprintProblems(
    paths.map((p) => [p, readFileSync(join(tree, p), "utf8")]),
    repoFootprint({ manifest, settings }),
  );
}

export function buildTree({
  manifest,
  readFile,
  dest,
  commit,
  settings,
  version,
  modulesDir,
}) {
  const files = factoryFiles(manifest);
  const dependencies = modulesDir
    ? runtimeDependencies(files, (p) => readFile(p).toString(), modulesDir)
    : {};
  const extra = generatedFiles({
    tests: testFilesIn(files),
    files,
    settings,
    version,
    dependencies,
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

function linkEntries(from, to, skip = () => false) {
  mkdirSync(to, { recursive: true });
  for (const e of readdirSync(from))
    if (!skip(e)) symlinkSync(join(from, e), join(to, e));
}

export function linkInstalled({ appModules, from, target, name }) {
  mkdirSync(join(target, "node_modules"), { recursive: true });
  for (const e of readdirSync(appModules)) {
    if (e === ".bin") continue;
    const src = join(appModules, e);
    if (e.startsWith("@"))
      linkEntries(
        src,
        join(target, "node_modules", e),
        (child) => `${e}/${child}` === name,
      );
    else symlinkSync(src, join(target, "node_modules", e));
  }
  mkdirSync(join(target, "node_modules/.bin"), { recursive: true });
  if (existsSync(join(appModules, ".bin")))
    linkEntries(
      join(appModules, ".bin"),
      join(target, "node_modules/.bin"),
      (bin) => bin === "factory",
    );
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

export function cleanGitEnv(env = process.env) {
  return Object.fromEntries(
    Object.entries(env).filter(([k]) => !k.startsWith("GIT_")),
  );
}

function sh(cmd, args, cwd) {
  const r = spawnSync(cmd, args, {
    cwd,
    encoding: "utf8",
    env: { ...cleanGitEnv(), [REHEARSAL_RUNNING_ENV]: "1" },
  });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

export function runStandalone({ tree, work, run = sh }) {
  const dir = join(work, "standalone");
  mkdirSync(dir, { recursive: true });
  cpSync(tree, dir, {
    recursive: true,
    filter: (src) => !/(?:^|[\\/])node_modules$/.test(src),
  });
  const install = run("npm", ["install", "--no-audit", "--no-fund"], dir);
  if (install.status !== 0)
    return { ...install, dir, out: `npm install failed:\n${install.out}` };
  return { ...run("npm", ["test"], dir), dir };
}

export function rehearse({
  root = process.cwd(),
  out = console.log,
  run = sh,
  runTests = runStandalone,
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
    modulesDir: join(root, "node_modules"),
  });
  out(`built ${files.length} files at ${tree} from ${commit}`);
  const treeBad = [
    ...treeProblems(tree),
    ...builtTreeFootprintProblems({ tree, manifest: manifest.files, settings }),
  ];
  if (treeBad.length) return { ok: false, error: treeBad.join("\n") };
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
  const declared = JSON.parse(
    readFileSync(join(tree, "package.json"), "utf8"),
  ).dependencies;
  vendorDependencies({
    names: Object.keys(declared ?? {}),
    modulesDir: join(root, "node_modules"),
    tree,
  });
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
  const tests = testFilesIn(files);
  const res = runTests({ tree, work, run });
  if (res.status !== 0)
    return {
      ok: false,
      error: `the built tree fails its own tests:\n${res.out.slice(-3000)}`,
    };
  out(
    `the factory command runs from the tarball in the app and the fixture project; the built tree passes ${tests.length} test files`,
  );
  return { ok: true, tree, app, fixture, standalone: res.dir, tarball, work };
}

if (process.argv[1]?.endsWith("rehearse.mjs")) {
  const result = rehearse();
  if (!result.ok) {
    console.error(result.error);
    process.exit(1);
  }
}
