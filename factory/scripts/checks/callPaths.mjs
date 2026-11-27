import { posix } from "node:path";

export const CALLER_FILES = [
  ".sandcastle/main.ts",
  "factory/.sandcastle/supervise.ts",
  "factory/.sandcastle/supervisor.ts",
];

const LOCAL_ONLY = new Set([
  "factory/.sandcastle/.env",
  "factory/.sandcastle/factory.env",
]);

const CALLED =
  /["'`\s]((?:factory\/|\.\.?\/)[\w./-]*\.(?:ts|mjs|sh|json))(?=["'`\s])/g;

const lineOf = (text, index) => text.slice(0, index).split("\n").length;

export function callPathProblems(file, text, exists) {
  const problems = [];
  for (const m of text.matchAll(CALLED)) {
    const ref = m[1];
    if (LOCAL_ONLY.has(ref)) continue;
    const clean = posix.normalize(ref);
    const fromFile = posix.join(posix.dirname(file), ref);
    if (!exists(clean) && !exists(fromFile)) {
      problems.push(
        `${file}:${lineOf(text, m.index)}: called path "${ref}" does not exist`,
      );
    }
  }
  return problems;
}
