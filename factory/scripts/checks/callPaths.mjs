import { posix } from "node:path";
import { factoryRel } from "../packageRoot.mjs";

export const CALLER_FILES = [
  ".sandcastle/main.ts",
  factoryRel(".sandcastle/supervise.ts"),
  factoryRel(".sandcastle/supervisor.ts"),
];

const LOCAL_ONLY = new Set([
  factoryRel(".sandcastle/.env"),
  factoryRel(".sandcastle/factory.env"),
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
