import { stripComments } from "../../node_modules/@johndowen/software-factory/factory/scripts/checks/comments.mjs";

const CORE_FORBIDDEN = [
  {
    pattern: /\b(?:window|document|self)\s*\./,
    what: "a DOM global",
    instead: "take what you need as a parameter or a port from the web package",
  },
  {
    pattern: /\bnavigator\b/,
    what: "navigator (Web Bluetooth)",
    instead: "depend on the BluetoothPort in deviceSearch.ts",
  },
  {
    pattern: /\b(?:localStorage|sessionStorage|indexedDB|IDBKeyRange)\b/,
    what: "browser storage",
    instead:
      "take a store interface (see outdoorStore.ts) and let web implement it",
  },
];

export function coreHeadlessProblems(file, source) {
  const code = stripComments(file, source);
  const problems = [];
  code.split("\n").forEach((line, index) => {
    for (const rule of CORE_FORBIDDEN) {
      if (rule.pattern.test(line)) {
        problems.push(
          `${file}:${index + 1} core must stay headless, found ${rule.what}; ${rule.instead}`,
        );
      }
    }
  });
  return problems;
}

export function coreEntryPoints(packageJson) {
  const exportsMap = JSON.parse(packageJson).exports ?? {};
  return Object.keys(exportsMap).map((key) =>
    key === "." ? "@turbo/core" : `@turbo/core/${key.slice(2)}`,
  );
}

export function coreImportProblems(file, source, entryPoints) {
  const problems = [];
  const code = stripComments(file, source);
  for (const m of code.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
    const spec = m[1];
    const reachesCore =
      spec.startsWith("@turbo/core") || /(?:^|\/)core\/src(?:\/|$)/.test(spec);
    if (reachesCore && !entryPoints.includes(spec)) {
      const line = code.slice(0, m.index).split("\n").length;
      problems.push(
        `${file}:${line} imports core internal "${spec}"; import from "@turbo/core" (its public entry point) instead`,
      );
    }
  }
  return problems;
}

export function devicePortProblems(file, source) {
  if (/webBluetooth\.ts$|\/testing\/|\.test\.tsx?$/.test(file)) return [];
  const problems = [];
  stripComments(file, source)
    .split("\n")
    .forEach((line, index) => {
      if (/\bnavigator\.bluetooth\b|\.requestDevice\s*\(|\.gatt\b/.test(line)) {
        problems.push(
          `${file}:${index + 1} touches Web Bluetooth outside the adapter; go through the BluetoothPort from @turbo/core, implemented in webBluetooth.ts`,
        );
      }
    });
  return problems;
}
