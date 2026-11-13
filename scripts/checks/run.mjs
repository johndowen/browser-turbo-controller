import { execSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  adrProblems,
  avoidTerms,
  glossaryProblems,
  newProblems,
  spacingProblems,
  spacingTokens,
} from "./checks.mjs";
import { commentProblems } from "./comments.mjs";

const webSrc = "packages/web/src";
const files = readdirSync(webSrc);
const problems = [];

const baseline = readFileSync("scripts/checks/glossary-baseline.txt", "utf8");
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

problems.push(...adrProblems(readdirSync("docs/adr")));

for (const path of execSync("git ls-files", { encoding: "utf8" }).split("\n")) {
  if (path && path !== "pnpm-lock.yaml") {
    problems.push(...commentProblems(path, readFileSync(path, "utf8")));
  }
}

for (const p of problems) console.error(`check: ${p}`);
process.exit(problems.length > 0 ? 1 : 0);
