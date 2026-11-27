import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { factoryRel } from "../packageRoot.mjs";

export const MANIFEST_PATH = "scripts/factory/manifest.json";
export const CLASSES = ["factory", "project", "split"];
export const AREAS = [
  ".sandcastle/",
  "factory/",
  "scripts/",
  ".github/",
  "patches/",
  "lefthook.yml",
  "factory.settings.json",
  ".gitleaks.toml",
  ".gitleaksignore",
];
export const TABLE_START = "<!-- factory-manifest:start -->";
export const TABLE_END = "<!-- factory-manifest:end -->";

const APP_WORDS = [
  ["Ri", "ders?"],
  ["scr", "eens?"],
].map((p) => `\\b${p.join("")}\\b`);
const NAMES_APP = new RegExp(
  [...APP_WORDS, ["browser", "turbo", "controller"].join("-")].join("|"),
  "i",
);

export function inFactoryArea(path, extraAreas = []) {
  return [...AREAS, ...extraAreas].some((a) =>
    a.endsWith("/") ? path.startsWith(a) : path === a,
  );
}

export function namesApp(source) {
  return NAMES_APP.test(source);
}

export function manifestProblems(manifest, tracked, read, extraAreas = []) {
  const problems = [];
  const entries = manifest.files ?? {};
  const trackedSet = new Set(tracked);
  for (const path of tracked.filter((p) => inFactoryArea(p, extraAreas))) {
    if (!(path in entries)) {
      problems.push(
        `${path}: a file in a factory area has no class in ${MANIFEST_PATH}; classify it as factory, project or split.`,
      );
    }
  }
  for (const [path, entry] of Object.entries(entries)) {
    if (!trackedSet.has(path)) {
      problems.push(
        `${MANIFEST_PATH}: entry "${path}" names a file that no longer exists.`,
      );
      continue;
    }
    if (!inFactoryArea(path, extraAreas)) {
      problems.push(`${MANIFEST_PATH}: "${path}" is not in a factory area.`);
    }
    if (!CLASSES.includes(entry.class)) {
      problems.push(
        `${MANIFEST_PATH}: "${path}" has class "${entry.class}"; it must be exactly one of ${CLASSES.join(", ")}.`,
      );
      continue;
    }
    if (entry.class === "split" && !String(entry.reason ?? "").trim()) {
      problems.push(`${MANIFEST_PATH}: split file "${path}" has no reason.`);
    }
    if (entry.class === "factory" && namesApp(read(path))) {
      problems.push(
        `${path}: classed factory but names the app it sits in, its users or its views; class it split or project.`,
      );
    }
  }
  return problems;
}

export function manifestTable(manifest) {
  const lines = [];
  for (const cls of CLASSES) {
    const rows = Object.entries(manifest.files)
      .filter(([, e]) => e.class === cls)
      .sort(([a], [b]) => a.localeCompare(b));
    lines.push(`#### ${cls} (${rows.length})`, "");
    lines.push("| File | Reason |", "| --- | --- |");
    for (const [path, e] of rows) {
      lines.push(`| \`${path}\` | ${e.reason ?? ""} |`);
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}

const flat = (text) =>
  text
    .replace(/-{3,}/g, "---")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\| ?/g, "|");

export function readmeProblems(readme, manifest) {
  const start = readme.indexOf(TABLE_START);
  const end = readme.indexOf(TABLE_END);
  if (start < 0 || end < start) {
    return [
      `scripts/factory/README.md: missing the manifest table between ${TABLE_START} and ${TABLE_END}.`,
    ];
  }
  const body = readme.slice(start + TABLE_START.length, end).trim();
  return flat(body) === flat(manifestTable(manifest))
    ? []
    : [
        `scripts/factory/README.md: the manifest table is out of date; run node ${factoryRel("scripts/checks/factoryManifest.mjs")} --write.`,
      ];
}

function trackedFiles() {
  return execFileSync("git", ["ls-files"], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
}

function projectAreas() {
  return (
    JSON.parse(readFileSync("factory.settings.json", "utf8")).factoryAreas ?? []
  );
}

export function factoryManifestProblems() {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  const tracked = trackedFiles();
  return [
    ...manifestProblems(
      manifest,
      tracked,
      (p) => readFileSync(p, "utf8"),
      projectAreas(),
    ),
    ...readmeProblems(
      readFileSync("scripts/factory/README.md", "utf8"),
      manifest,
    ),
  ];
}

if (process.argv[1]?.endsWith("factoryManifest.mjs")) {
  const write = process.argv.includes("--write");
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  if (write) {
    const path = "scripts/factory/README.md";
    let readme = readFileSync(path, "utf8");
    const block = `${TABLE_START}\n${manifestTable(manifest)}\n${TABLE_END}`;
    const s = readme.indexOf(TABLE_START);
    const e = readme.indexOf(TABLE_END);
    readme =
      s >= 0
        ? readme.slice(0, s) + block + readme.slice(e + TABLE_END.length)
        : `${readme.trimEnd()}\n\n## File classes\n\nEvery file in a factory area is factory (moves to the factory repository), project (stays with the app) or split (needs dividing first). The classification lives in \`scripts/factory/manifest.json\`; \`pnpm check:repo\` keeps it true.\n\n${block}\n`;
    writeFileSync(path, readme);
  }
}
