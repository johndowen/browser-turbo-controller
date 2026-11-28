import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { doorOf } from "./pr-body.mjs";
import { upgradeHold } from "./upgrade.mjs";

export const GENERATED_MARKER = "<!-- ship-generated-body -->";

const ONE_WAY_RULES = [
  [/(^|\/)migrations?\//i, "migrates or deletes data"],
  [
    /(^|\/)(schema|migrate)[^/]*\.(sql|ts|mjs|js)$/i,
    "migrates or deletes data",
  ],
  [/(^|\/)\.env(\.|$)/i, "touches secrets"],
  [/(^|\/)secrets?[^/]*$/i, "touches secrets"],
  [/^\.github\/workflows\/deploy\.yml$/i, "changes deployment settings"],
];

export function projectDoorRules(settings) {
  return (settings?.door?.oneWay ?? []).map((r) => [
    new RegExp(r.pattern, r.flags ?? "i"),
    r.why,
  ]);
}

function configuredDoorRules() {
  return existsSync("factory.settings.json")
    ? projectDoorRules(
        JSON.parse(readFileSync("factory.settings.json", "utf8")),
      )
    : [];
}

export function doorOfFiles(files, projectRules = configuredDoorRules()) {
  const reasons = [];
  const rules = [...ONE_WAY_RULES, ...projectRules];
  for (const file of files) {
    const hit = rules.find(([re]) => re.test(file));
    if (hit) reasons.push({ file, why: hit[1] });
  }
  return { door: reasons.length ? "one-way" : "two-way", reasons };
}

export function describeDoor({ door, reasons }) {
  if (door === "two-way") return "two-way: a revert undoes it.";
  const list = reasons
    .slice(0, 5)
    .map((r) => `${r.file} (${r.why})`)
    .join(", ");
  return `one-way: ${list}.`;
}

export function mergeDecision({ files, checks, body, doorRules }) {
  const verdict = doorOfFiles(files, doorRules);
  if (verdict.door === "two-way" && body != null && doorOf(body) === "one-way")
    return {
      action: "hold",
      reason:
        "One-way door, left open for the owner: the pull request body declares a one-way Door.",
    };
  if (verdict.door === "one-way")
    return {
      action: "hold",
      reason: `One-way door, left open for the owner: ${describeDoor(verdict)}`,
    };
  if (body?.includes(GENERATED_MARKER))
    return {
      action: "hold",
      reason:
        "Not merging the body ship generated: write the real body to the pull request template first.",
    };
  if (checks.length === 0)
    return { action: "wait", reason: "No CI checks have reported yet." };
  const failed = checks.filter((c) => ["fail", "cancel"].includes(c.bucket));
  if (failed.length)
    return {
      action: "block",
      reason: `Red CI, not merging: ${failed.map((c) => c.name).join(", ")}.`,
    };
  if (checks.some((c) => c.bucket !== "pass" && c.bucket !== "skipping"))
    return { action: "wait", reason: "CI checks are still running." };
  return {
    action: "merge",
    reason: "Two-way door and every CI check is green.",
  };
}

function factoryPackageName() {
  const settings = existsSync("factory.settings.json")
    ? JSON.parse(readFileSync("factory.settings.json", "utf8"))
    : {};
  return settings.factoryPackage?.scope
    ? `${settings.factoryPackage.scope}/software-factory`
    : "";
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function main(argv) {
  const base = argv[1] ?? "origin/main";
  const files = git("diff", "--name-only", `${base}...HEAD`)
    .split("\n")
    .filter(Boolean);
  if (argv[0] === "--decide") {
    const checks = JSON.parse(process.env.CHECKS_JSON || "[]");
    const d = mergeDecision({
      files,
      checks,
      body: process.env.PR_BODY,
    });
    const hold = upgradeHold(process.env.PR_TITLE, factoryPackageName());
    if (d.action === "merge" && hold) console.log(`hold: ${hold}`);
    else console.log(`${d.action}: ${d.reason}`);
  } else {
    console.error("usage: door.mjs --decide [base]");
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  main(process.argv.slice(2));
