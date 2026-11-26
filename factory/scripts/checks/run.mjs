import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { factoryManifestProblems } from "../../../scripts/checks/factoryManifest.mjs";
import { securityOwnerProblem } from "../factory/settings.mjs";
import {
  coreEntryPoints,
  coreHeadlessProblems,
  coreImportProblems,
  devicePortProblems,
} from "./boundaries.mjs";
import {
  avoidTerms,
  glossaryProblems,
  newProblems,
  spacingProblems,
  spacingTokens,
} from "./checks.mjs";
import { commentProblems } from "./comments.mjs";
import {
  adrFolderProblems,
  adrMentionProblems,
  proseRuleProblems,
  readyAssigneeProblems,
} from "./factoryRules.mjs";
import { gateTextProblems } from "./gateRules.mjs";
import { guardrailProblems, knownChecks } from "./guardrails.mjs";
import { ownerNotifyProblems } from "./notifyRules.mjs";
import { outcomeTextProblems } from "./outcomeRules.mjs";
import { configProjects, platformProblems } from "./platforms.mjs";
import { pushProblems } from "./pushRules.mjs";
import { referenceProblems } from "./references.mjs";
import { secretRuleProblems } from "./secretRules.mjs";
import { storageDocProblems } from "./storageRules.mjs";
import { unsafeFindings, unsafeProblems } from "./unsafe.mjs";

const webSrc = "packages/web/src";
const skippedDirs = new Set([
  ".git",
  "node_modules",
  "dist",
  "coverage",
  ".pnpm-store",
  ".vercel",
  "shots",
  "test-results",
  "playwright-report",
]);

function listFiles(root) {
  return readdirSync(root, { withFileTypes: true })
    .flatMap((entry) => {
      const path = root === "." ? entry.name : `${root}/${entry.name}`;
      if (entry.isDirectory()) {
        return skippedDirs.has(entry.name) ? [] : listFiles(path);
      }
      return entry.isFile() ? [path] : [];
    })
    .sort();
}

const files = readdirSync(webSrc);
const problems = [];

const baseline = readFileSync(
  "factory/scripts/checks/glossary-baseline.txt",
  "utf8",
);
const glossaryFound = [];
const terms = avoidTerms(readFileSync("GLOSSARY.md", "utf8"));
for (const name of files.filter(
  (f) => f.endsWith(".tsx") && !f.includes(".test."),
)) {
  glossaryFound.push(
    ...glossaryProblems(
      `${webSrc}/${name}`,
      readFileSync(join(webSrc, name), "utf8"),
      terms,
    ),
  );
}

if (process.argv.includes("--write-baseline")) {
  console.log(glossaryFound.map((p) => p.key).join("\n"));
  process.exit(0);
}
problems.push(...newProblems(glossaryFound, baseline).map((p) => p.message));

const sizes = spacingTokens(readFileSync(join(webSrc, "tokens.css"), "utf8"));
for (const name of files.filter(
  (f) => f.endsWith(".css") && f !== "tokens.css",
)) {
  problems.push(
    ...spacingProblems(
      `${webSrc}/${name}`,
      readFileSync(join(webSrc, name), "utf8"),
      sizes,
    ),
  );
}

problems.push(...adrFolderProblems(listFiles(".")));

const ownerProblem = existsSync("factory.settings.json")
  ? securityOwnerProblem(readFileSync("factory.settings.json", "utf8"))
  : "factory.settings.json is missing. It names the security owner.";
if (ownerProblem) problems.push(ownerProblem);

for (const path of listFiles(".")) {
  if (path && path !== "pnpm-lock.yaml") {
    problems.push(...commentProblems(path, readFileSync(path, "utf8")));
  }
}

for (const path of listFiles(".").filter(
  (f) =>
    /^(?:\.sandcastle|scripts|\.github)\//.test(f) &&
    /\.(?:md|mjs|ts|ya?ml)$/.test(f) &&
    !/\.test\.(?:mjs|ts)$/.test(f) &&
    f !== "factory/scripts/checks/factoryRules.mjs",
)) {
  problems.push(...readyAssigneeProblems(path, readFileSync(path, "utf8")));
}

for (const path of listFiles(".").filter(
  (f) =>
    /^(?:(?:factory\/)?\.sandcastle\/[^/]+\.ts|(?:factory\/)?scripts\/factory\/[^/]+\.(?:sh|mjs)|\.github\/workflows\/.*\.ya?ml)$/.test(
      f,
    ) && !/\.test\.(?:mjs|ts)$/.test(f),
)) {
  problems.push(...pushProblems(path, readFileSync(path, "utf8")));
}

for (const path of listFiles(".").filter((f) =>
  /^(?:(?:factory\/)?\.sandcastle\/(?:supervise|main|usageLimit)\.ts|factory\/scripts\/factory\/ship\.mjs)$/.test(
    f,
  ),
)) {
  problems.push(...ownerNotifyProblems(path, readFileSync(path, "utf8")));
}

for (const path of [
  "factory/.sandcastle/supervisor.ts",
  "factory/.sandcastle/usageLimit.ts",
  ".sandcastle/main.ts",
]) {
  problems.push(...outcomeTextProblems(path, readFileSync(path, "utf8")));
}

problems.push(
  ...gateTextProblems(
    "factory/.sandcastle/gates.ts",
    readFileSync("factory/.sandcastle/gates.ts", "utf8"),
  ),
);

const docFiles = [
  "CLAUDE.md",
  "README.md",
  "GLOSSARY.md",
  ...listFiles(".").filter(
    (f) =>
      /\.md$/.test(f) &&
      (f.startsWith("docs/") ||
        f.startsWith(".sandcastle/") ||
        f.startsWith("factory/") ||
        f.startsWith(".github/") ||
        /^(?:e2e|(?:factory\/)?scripts\/[\w-]+)\/README\.md$/.test(f)),
  ),
];
const rootScripts = Object.keys(
  JSON.parse(readFileSync("package.json", "utf8")).scripts,
);
for (const path of listFiles(".").filter(
  (f) =>
    ((/^(?:\.sandcastle|factory|scripts|\.github|docs)\//.test(f) ||
      /^[\w.-]+\.md$/.test(f)) &&
      /\.(?:md|mjs|ts|sh|json|ya?ml|example)$/.test(f) &&
      !/\.test\.(?:mjs|ts)$/.test(f) &&
      !f.startsWith("scripts/checks/") &&
      !f.startsWith("factory/scripts/checks/")) ||
    f === "scripts/checks/guardrails.json",
)) {
  problems.push(...adrMentionProblems(path, readFileSync(path, "utf8")));
}

for (const path of new Set(docFiles)) {
  problems.push(
    ...referenceProblems(path, readFileSync(path, "utf8"), {
      exists: existsSync,
      scripts: rootScripts,
    }),
  );
}

const entryPoints = coreEntryPoints(
  readFileSync("packages/core/package.json", "utf8"),
);
for (const path of listFiles("packages").filter((f) =>
  /\.(?:ts|tsx)$/.test(f),
)) {
  const source = readFileSync(path, "utf8");
  const isTest = /\.test\.tsx?$/.test(path);
  if (path.startsWith("packages/core/src/") && !isTest) {
    problems.push(...coreHeadlessProblems(path, source));
  }
  if (path.startsWith("packages/web/")) {
    if (path.startsWith("packages/web/src/"))
      problems.push(...coreImportProblems(path, source, entryPoints));
    problems.push(...devicePortProblems(path, source));
  }
}

const unsafeFound = [];
for (const path of [...listFiles("packages"), ...listFiles("e2e")].filter((f) =>
  /\.(?:ts|tsx)$/.test(f),
)) {
  unsafeFound.push(...unsafeFindings(path, readFileSync(path, "utf8")));
}
if (process.argv.includes("--write-unsafe-baseline")) {
  console.log(unsafeFound.map((f) => f.key).join("\n"));
  process.exit(0);
}
problems.push(
  ...unsafeProblems(
    unsafeFound,
    readFileSync("factory/scripts/checks/unsafe-baseline.txt", "utf8"),
  ),
);

problems.push(
  ...storageDocProblems(
    readFileSync("docs/storage.md", "utf8"),
    listFiles("packages")
      .filter((f) => /\/src\/.*\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .map((f) => [f, readFileSync(f, "utf8")]),
  ),
);

problems.push(
  ...guardrailProblems(
    readFileSync("scripts/checks/guardrails.json", "utf8"),
    knownChecks,
  ),
);

problems.push(
  ...proseRuleProblems(
    readFileSync("scripts/checks/guardrails.json", "utf8"),
    readFileSync("CLAUDE.md", "utf8"),
  ),
);

problems.push(
  ...platformProblems(
    readFileSync("scripts/checks/guardrails.json", "utf8"),
    configProjects(readFileSync("playwright.config.ts", "utf8")),
  ),
);

problems.push(
  ...secretRuleProblems(
    readFileSync("README.md", "utf8"),
    readFileSync(".gitleaks.toml", "utf8"),
    readFileSync("scripts/checks/guardrails.json", "utf8"),
  ),
);

problems.push(...factoryManifestProblems());

for (const p of problems) console.error(`check: ${p}`);
process.exit(problems.length > 0 ? 1 : 0);
