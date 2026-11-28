import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const FACTORY_PATHS = [
  ".sandcastle/",
  "factory/",
  "scripts/factory/",
  "scripts/checks/",
  "scripts/ci/",
  "scripts/gardener/",
  ".github/workflows/gardener.yml",
  ".github/workflows/factory-gardener.yml",
  ".github/workflows/factory-smoke.yml",
  ".github/workflows/factory-pr-body.yml",
  ".github/workflows/pr-body.yml",
  ".github/workflows/triage-idea.yml",
  ".github/triage/",
  "lefthook.yml",
  "factory.settings.json",
  ".gitleaks.toml",
  ".gitleaksignore",
  "CLAUDE.md",
];

function projectScope() {
  return existsSync("factory.settings.json")
    ? (JSON.parse(readFileSync("factory.settings.json", "utf8")).scope ?? {})
    : {};
}

function projectFactoryPaths() {
  return projectScope().factoryPaths ?? [];
}

export const SHARED_PATHS = [
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "package.json",
  ".github/workflows/ci.yml",
  ".github/workflows/factory-ci.yml",
  "biome.json",
  "knip.json",
  "patches/",
];

const matches = (list, path) =>
  list.some((p) => (p.endsWith("/") ? path.startsWith(p) : path === p));

export function classifyPath(path) {
  if (matches(SHARED_PATHS, path)) return "shared";
  if (matches([...FACTORY_PATHS, ...projectFactoryPaths()], path))
    return "factory";
  return "app";
}

export function runsBrowser(path, config = projectScope()) {
  if (matches(config.browserPaths ?? [], path)) return true;
  const known =
    matches(SHARED_PATHS, path) ||
    matches([...FACTORY_PATHS, ...(config.factoryPaths ?? [])], path);
  return !known && config.unmatchedRunsBrowser === true;
}

export function scopeOfFiles(files) {
  if (files === null) return { factory: true, app: true, browser: true };
  const scope = { factory: false, app: false, browser: false };
  const config = projectScope();
  for (const file of files) {
    if (runsBrowser(file, config)) scope.browser = true;
    const kind = classifyPath(file);
    if (kind === "shared") {
      scope.factory = true;
      scope.app = true;
    } else scope[kind] = true;
  }
  return scope;
}

export const APP_JOBS = ["test", "build"];
export const BROWSER_JOBS = ["browser", "browser-shard"];
export const FACTORY_JOBS = ["repo-checks"];
export const ALWAYS_JOBS = [
  "typecheck",
  "lint",
  "dead-code",
  "audit",
  "secrets",
];

export function expectedJobs(scope) {
  return [
    ...ALWAYS_JOBS,
    ...(scope.app ? APP_JOBS : []),
    ...(scope.browser ? BROWSER_JOBS : []),
    ...(scope.factory ? FACTORY_JOBS : []),
  ];
}

export function gateScope([app, factory, browser]) {
  return {
    app: app === "true",
    factory: factory === "true",
    browser: browser ? browser === "true" : app === "true",
  };
}

export function gateProblems(scope, results) {
  const problems = [];
  const expected = new Set(expectedJobs(scope));
  for (const [job, result] of Object.entries(results)) {
    if (job === "scope") {
      if (result !== "success") {
        problems.push(`scope: its result was ${result}, not success.`);
      }
    } else if (expected.has(job)) {
      if (result !== "success") {
        problems.push(
          `${job}: should have run and its result was ${result}, not success.`,
        );
      }
    } else if (result !== "skipped") {
      problems.push(
        `${job}: not touched by this change but its result was ${result}.`,
      );
    }
  }
  for (const job of expected) {
    if (!(job in results) && !FACTORY_JOBS.includes(job))
      problems.push(`${job}: should have run, no result.`);
  }
  return problems;
}

export function changedFiles(base, head, run = execFileSync) {
  if (!base || /^0+$/.test(base)) return null;
  try {
    const out = run("git", ["diff", "--name-only", `${base}...${head}`], {
      encoding: "utf8",
    });
    return out.split("\n").filter(Boolean);
  } catch {
    return null;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === "outputs") {
    const files = changedFiles(rest[0], rest[1] ?? "HEAD");
    const s = scopeOfFiles(files);
    console.log(`factory=${s.factory}\napp=${s.app}\nbrowser=${s.browser}`);
  } else if (cmd === "gate") {
    const scope = gateScope(rest);
    const needs = JSON.parse(process.env.NEEDS ?? "{}");
    const results = Object.fromEntries(
      Object.entries(needs).map(([k, v]) => [k, v.result]),
    );
    const problems = gateProblems(scope, results);
    for (const p of problems) console.error(p);
    process.exit(problems.length ? 1 : 0);
  }
}
