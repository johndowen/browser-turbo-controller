import { factoryRel } from "../packageRoot.mjs";
import { findComments } from "./comments.mjs";

const RULES = [
  {
    rule: "any",
    pattern: /(?<=[:<,|&(=]\s*|\bas\s+|\bextends\s+)any(?![\w$])/g,
    instead:
      "use a specific type, or unknown and narrow it with a guard; fix the source type if it is the one that says any",
  },
  {
    rule: "non-null",
    pattern: /(?<=[\w)\]])!(?=[.[(),;:\s}\]]|$)/g,
    instead:
      "narrow with a check or early return, or change the source type so it cannot be undefined",
  },
  {
    rule: "cast",
    pattern: /\bas\s+(?!const\b|unknown\b)[\w{[(]/g,
    instead:
      "narrow with a type guard, fix the source type, or use satisfies; only as const and as unknown are allowed",
  },
];

function blankComments(file, source) {
  let out = source;
  for (const c of findComments(file, source).reverse()) {
    out =
      out.slice(0, c.start) +
      out.slice(c.start, c.end).replace(/[^\n]/g, " ") +
      out.slice(c.end);
  }
  return out;
}

function maskLiterals(code) {
  return code
    .replace(/\b(?:import|export)\b[^;]*?\bfrom\s*(["'])[^"']*\1/g, (m) =>
      m.replace(/[^\n]/g, " "),
    )
    .replace(
      /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g,
      (m) => m.replace(/[^\n]/g, " "),
    );
}

export function unsafeFindings(file, source) {
  const code = maskLiterals(blankComments(file, source));
  const original = source.split("\n");
  const found = [];
  code.split("\n").forEach((line, index) => {
    for (const { rule, pattern, instead } of RULES) {
      for (const _ of line.matchAll(pattern)) {
        const text = (original[index] ?? "").trim();
        found.push({
          key: `${file} | ${rule} | ${text}`,
          message: `${file}:${index + 1} unsafe typing (${rule}): "${text}"; ${instead}`,
        });
      }
    }
  });
  return found;
}

export function unsafeProblems(found, baseline) {
  const allowed = new Map();
  for (const raw of baseline.split("\n")) {
    const key = raw.trim();
    if (key && !key.startsWith("#")) {
      allowed.set(key, (allowed.get(key) ?? 0) + 1);
    }
  }
  const problems = [];
  for (const f of found) {
    const left = allowed.get(f.key) ?? 0;
    if (left > 0) allowed.set(f.key, left - 1);
    else problems.push(f.message);
  }
  for (const [key, left] of allowed) {
    if (left > 0) {
      problems.push(
        `${factoryRel("scripts/checks/unsafe-baseline.txt")}: "${key}" is no longer in the code; remove it from the baseline (${left}x)`,
      );
    }
  }
  return problems;
}
