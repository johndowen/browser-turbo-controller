import { existsSync, readdirSync, readFileSync } from "node:fs";

export const NON_SWITCHABLE = [
  "factory-push",
  "secret-rules",
  "one-way-door",
  "human-queue-limit",
  "test-integrity",
];

const SKIPPED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "coverage",
  ".pnpm-store",
  "shots",
  "test-results",
  "playwright-report",
]);

function listFiles(root, ignored) {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .flatMap((entry) => {
      const path = root === "." ? entry.name : `${root}/${entry.name}`;
      if (entry.isDirectory()) {
        return SKIPPED_DIRS.has(entry.name) || ignored.has(entry.name)
          ? []
          : listFiles(path, ignored);
      }
      return entry.isFile() ? [path] : [];
    })
    .sort();
}

export function createContext(argv = [], config = {}) {
  const cache = new Map();
  const ignored = new Set(config.ignoredDirs ?? []);
  return {
    argv,
    config,
    projectCheckNames: [],
    exists: existsSync,
    read: (path) => readFileSync(path, "utf8"),
    list(root = ".") {
      if (!cache.has(root)) cache.set(root, listFiles(root, ignored));
      return cache.get(root);
    },
  };
}

export function disabledProblems(config) {
  const disabled = config?.disabledChecks ?? {};
  const problems = [];
  for (const [name, reason] of Object.entries(disabled)) {
    if (NON_SWITCHABLE.includes(name)) {
      problems.push(
        `factory.settings.json switches off "${name}", a rule no project can switch off.`,
      );
    } else if (typeof reason !== "string" || reason.trim() === "") {
      problems.push(
        `factory.settings.json switches off "${name}" without a reason. Record why in disabledChecks.`,
      );
    }
  }
  return problems;
}

export function layerProblems(factoryChecks, projectChecks) {
  const factoryNames = new Set(factoryChecks.map((c) => c.name));
  return projectChecks
    .filter((c) => factoryNames.has(c.name))
    .map(
      (c) =>
        `project check "${c.name}" has the name of a factory check. A project adds checks to its layer and never edits the factory layer.`,
    );
}

export function runChecks({
  factoryChecks,
  projectChecks = [],
  config = {},
  ctx = createContext(),
}) {
  const problems = [
    ...disabledProblems(config),
    ...layerProblems(factoryChecks, projectChecks),
  ];
  const disabled = config?.disabledChecks ?? {};
  const ran = [];
  const factoryNames = new Set(factoryChecks.map((c) => c.name));
  const isSwitchedOff = (name) =>
    !NON_SWITCHABLE.includes(name) &&
    typeof disabled[name] === "string" &&
    disabled[name].trim() !== "";
  const projectOnly = projectChecks.filter((c) => !factoryNames.has(c.name));
  const enabled = [
    ...factoryChecks.filter((c) => !isSwitchedOff(c.name)),
    ...projectOnly,
  ];
  for (const check of enabled) {
    ran.push(check.name);
    problems.push(...check.run(ctx));
  }
  return { problems, ran };
}
