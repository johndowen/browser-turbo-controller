import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";

export const MANIFEST_PATH = "scripts/factory/manifest.json";
export const PROJECT_SEAMS = new Set([
  "factory/scripts/checks/run.mjs",
  "factory/scripts/checks/runner.test.mjs",
  "factory/scripts/checks/ownerRules.test.mjs",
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

export function buildTree({ manifest, readFile, dest, commit }) {
  const files = factoryFiles(manifest);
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

export function installInto({ tree, files, target }) {
  for (const path of files) {
    mkdirSync(dirname(join(target, path)), { recursive: true });
    cpSync(join(tree, path), join(target, path));
  }
}

export function testFilesIn(files) {
  return files.filter((f) => /\.test\.(?:mjs|ts)$/.test(f));
}

function sh(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8" });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

export function rehearse({
  root = process.cwd(),
  out = console.log,
  runTests = (cwd, tests) =>
    sh(join(root, "node_modules/.bin/tsx"), ["--test", ...tests], cwd),
} = {}) {
  const manifest = JSON.parse(readFileSync(join(root, MANIFEST_PATH), "utf8"));
  const readFile = (p) => readFileSync(join(root, p));
  const files = factoryFiles(manifest);
  const outside = outsideDependencies(files, (p) => readFile(p).toString());
  if (outside.length) return { ok: false, error: outside.join("\n") };
  const commit = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
    env: CLEAN_ENV,
  }).trim();
  const work = mkdtempSync(join(tmpdir(), "factory-rehearsal-"));
  const tree = join(work, "factory");
  buildTree({ manifest, readFile, dest: tree, commit });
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
  for (const path of kept) {
    mkdirSync(dirname(join(app, path)), { recursive: true });
    cpSync(join(root, path), join(app, path));
  }
  installInto({ tree, files, target: app });
  symlinkSync(join(root, "node_modules"), join(app, "node_modules"));
  const tests = testFilesIn(files);
  const run = runTests(app, tests);
  if (run.status !== 0) {
    return {
      ok: false,
      error: `the factory fails its own tests when installed from the built tree:\n${run.out.slice(-3000)}`,
    };
  }
  out(
    `installed into the app and the fixture project: ${tests.length} test files pass`,
  );
  return { ok: true, tree, app, work };
}

if (process.argv[1]?.endsWith("rehearse.mjs")) {
  const result = rehearse();
  if (!result.ok) {
    console.error(result.error);
    process.exit(1);
  }
}
