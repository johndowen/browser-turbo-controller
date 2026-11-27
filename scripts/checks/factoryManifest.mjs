import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

export const MANIFEST_PATH = "scripts/factory/manifest.json";
export const CLASSES = ["factory", "project", "split"];
export const AREAS = [
  ".sandcastle/",
  "factory/",
  "scripts/",
  ".github/",
  "port/",
  "patches/",
  "lefthook.yml",
  "factory.settings.json",
  ".gitleaks.toml",
  ".gitleaksignore",
];
export const TABLE_START = "<!-- factory-manifest:start -->";
export const TABLE_END = "<!-- factory-manifest:end -->";

const NAMES_APP = /\bRiders?\b|\bscreens?\b|browser-turbo-controller/i;

export function inFactoryArea(path) {
  return AREAS.some((a) => (a.endsWith("/") ? path.startsWith(a) : path === a));
}

export function namesApp(source) {
  return NAMES_APP.test(source);
}

export function manifestProblems(manifest, tracked, read) {
  const problems = [];
  const entries = manifest.files ?? {};
  const trackedSet = new Set(tracked);
  for (const path of tracked.filter(inFactoryArea)) {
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
    if (!inFactoryArea(path)) {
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
        `${path}: classed factory but names the Rider app, its Rider or its screens; class it split or project.`,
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
        "scripts/factory/README.md: the manifest table is out of date; run node scripts/checks/factoryManifest.mjs --write.",
      ];
}

function trackedFiles() {
  return execFileSync("git", ["ls-files"], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
}

export function factoryManifestProblems() {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  const tracked = trackedFiles();
  return [
    ...manifestProblems(manifest, tracked, (p) => readFileSync(p, "utf8")),
    ...readmeProblems(
      readFileSync("scripts/factory/README.md", "utf8"),
      manifest,
    ),
  ];
}

const PROJECT = [
  /^scripts\/checks\/projectLayer\.mjs$/,
  /^scripts\/shots\//,
  /^scripts\/shots\.mjs$/,
  /^scripts\/coach-clips\//,
  /^scripts\/apple-music/,
  /^scripts\/spotify-lookup/,
  /^scripts\/verify-pwa/,
  /^scripts\/dev-lan/,
  /^scripts\/check-playwright/,
  /^scripts\/m\.tmp$/,
  /^\.github\/workflows\/(deploy|port-)/,
  /^\.github\/ISSUE_TEMPLATE\//,
  /^\.github\/dependabot/,
  /^\.sandcastle\/(CODING|UX)_STANDARD\.md$/,
  /^\.sandcastle\/project\//,
  /^\.sandcastle\/fixtures\//,
  /^port\//,
];

function generate() {
  const files = {};
  for (const path of trackedFiles().filter(inFactoryArea)) {
    if (path === MANIFEST_PATH) continue;
    if (PROJECT.some((r) => r.test(path))) {
      files[path] = {
        class: "project",
        reason: "belongs to the app's own product and delivery",
      };
    } else if (namesApp(readFileSync(path, "utf8"))) {
      files[path] = {
        class: "split",
        reason:
          "factory process mixed with app-specific wording; divide before moving",
      };
    } else {
      files[path] = { class: "factory", reason: "factory process only" };
    }
  }
  files[MANIFEST_PATH] = {
    class: "split",
    reason:
      "its file list names the app's own files, so the list stays while the checks move",
  };
  return { files: Object.fromEntries(Object.entries(files).sort()) };
}

if (process.argv[1]?.endsWith("factoryManifest.mjs")) {
  const write = process.argv.includes("--write");
  const generated = write && !process.argv.includes("--table-only");
  let manifest;
  if (generated) {
    manifest = generate();
    writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  } else {
    manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
  }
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
