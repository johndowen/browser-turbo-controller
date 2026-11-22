import { dirname, posix } from "node:path";

const BUILTIN_PNPM = new Set([
  "install",
  "add",
  "remove",
  "exec",
  "dlx",
  "run",
  "test",
  "audit",
  "update",
  "store",
  "rebuild",
  "start",
]);

const LOCAL_ONLY = new Set([".sandcastle/.env", ".sandcastle/factory.env"]);

function lineOf(text, index) {
  return text.slice(0, index).split("\n").length;
}

function looksLikePath(token) {
  if (/[\s*<>{}$|:=,()[\]!?"'@#]/.test(token)) return false;
  if (/^(~|\/|\.\.|https?)/.test(token)) return false;
  return /\/[\w.-]+$/.test(token);
}

export function referenceProblems(file, text, { exists, scripts }) {
  const problems = [];
  const lines = text.split("\n");
  const report = (index, ref, what) =>
    problems.push(
      `${file}:${lineOf(text, index)}: ${what} "${ref}" does not exist`,
    );

  for (const m of text.matchAll(/`([^`\n]+)`/g)) {
    const token = m[1].trim();
    const script = token.match(/^pnpm (?:run )?([a-z][\w:-]*)/);
    if (script) {
      if (!BUILTIN_PNPM.has(script[1]) && !scripts.includes(script[1])) {
        report(m.index, `pnpm ${script[1]}`, "script");
      }
      continue;
    }
    if (!looksLikePath(token) || LOCAL_ONLY.has(token)) continue;
    if (/\bbranch\b/.test(lines[lineOf(text, m.index) - 1])) continue;
    const clean = token.replace(/^\.\//, "").replace(/\/$/, "");
    if (![clean, posix.join(dirname(file), clean)].some(exists)) {
      report(m.index, token, "path");
    }
  }

  return problems;
}
