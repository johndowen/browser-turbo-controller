import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { securityOwnerProblem } from "../factory/settings.mjs";
import { packageRoot } from "../packageRoot.mjs";
import { projectConfigProblem } from "./projectConfig.mjs";

const FILE = "factory.settings.json";
const DEFAULT_VERSION = "0.0.0";

const parse = (v) => {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v.trim());
  return m ? m.slice(1).map(Number) : null;
};

function compare(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
export function satisfies(version, range) {
  const have = parse(version);
  if (!have || typeof range !== "string" || range.trim() === "") return false;
  for (const term of range.trim().split(/\s+/)) {
    const m = /^(\^|~|>=|<=|>|<|=)?(\d+\.\d+\.\d+)$/.exec(term);
    if (!m) return false;
    const want = parse(m[2]);
    const c = compare(have, want);
    const upper = (n) => {
      const top = [...want];
      top[n] += 1;
      for (let i = n + 1; i < 3; i++) top[i] = 0;
      return top;
    };
    const ok = {
      undefined: c === 0,
      "=": c === 0,
      ">=": c >= 0,
      ">": c > 0,
      "<=": c <= 0,
      "<": c < 0,
      "~": c >= 0 && compare(have, upper(1)) < 0,
      "^": c >= 0 && compare(have, upper(want[0] > 0 ? 0 : 1)) < 0,
    }[m[1]];
    if (!ok) return false;
  }
  return true;
}

export function factoryVersion() {
  const file = join(packageRoot(), "package.json");
  if (!existsSync(file)) return DEFAULT_VERSION;
  return JSON.parse(readFileSync(file, "utf8")).version ?? DEFAULT_VERSION;
}
export function startupProblem(dir, version = factoryVersion()) {
  const file = join(dir, FILE);
  if (!existsSync(file)) {
    return `${FILE} is missing from ${dir}; first missing field: securityOwner.`;
  }
  const text = readFileSync(file, "utf8");
  const problem = securityOwnerProblem(text) ?? projectConfigProblem(text);
  if (problem) return problem.replace(/\s+/g, " ");
  const { engine } = JSON.parse(text);
  if (engine !== undefined && !satisfies(version, engine)) {
    return `${FILE} engine "${engine}" does not support factory version ${version}; set engine to a range that includes it, or install a supported factory version.`;
  }
  return null;
}
