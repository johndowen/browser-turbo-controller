import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const COMMAND_IDS = [
  "typecheck",
  "lint",
  "deadCode",
  "unit",
  "coverageSummary",
  "build",
  "pwa",
  "e2e",
  "shots",
  "audit",
  "secrets",
  "repoChecks",
  "factoryTests",
];

export const PACKAGE_MANAGERS = {
  pnpm: { exec: "pnpm exec", cache: "pnpm" },
  npm: { exec: "npx", cache: "npm" },
  yarn: { exec: "yarn", cache: "yarn" },
  bun: { exec: "bunx", cache: "" },
};

export function ciConfigProblem(text, file = "factory.settings.json") {
  let settings;
  try {
    settings = JSON.parse(text);
  } catch {
    return `${file} is not valid JSON.`;
  }
  const ci = settings?.ci;
  if (!ci || typeof ci !== "object")
    return `${file} has no ci section (ci.commands, ci.install, ci.nodeVersion).`;
  if (!Object.hasOwn(PACKAGE_MANAGERS, ci.packageManager))
    return `${file} ci.packageManager must be one of ${Object.keys(PACKAGE_MANAGERS).join(", ")}.`;
  if (typeof ci.install !== "string" || ci.install.trim() === "")
    return `${file} ci.install must be a command.`;
  if (!Number.isInteger(ci.nodeVersion) || ci.nodeVersion < 1)
    return `${file} ci.nodeVersion must be a whole number.`;
  if (!Number.isInteger(ci.browserShards) || ci.browserShards < 1)
    return `${file} ci.browserShards must be a whole number of 1 or more.`;
  if (
    typeof ci.liveSiteUrl !== "string" ||
    !/^https?:\/\//.test(ci.liveSiteUrl)
  )
    return `${file} ci.liveSiteUrl must be an http(s) URL.`;
  const env = ci.buildEnv ?? {};
  if (
    typeof env !== "object" ||
    Object.values(env).some((v) => typeof v !== "string")
  )
    return `${file} ci.buildEnv must map names to text values.`;
  for (const id of COMMAND_IDS) {
    const c = ci.commands?.[id];
    if (typeof c !== "string" || c.trim() === "")
      return `${file} ci.commands.${id} must be a command.`;
  }
  return null;
}

export function readCiConfig(file = "factory.settings.json") {
  const text = readFileSync(file, "utf8");
  const problem = ciConfigProblem(text, file);
  if (problem) throw new Error(problem);
  const ci = JSON.parse(text).ci;
  return { ...ci, exec: PACKAGE_MANAGERS[ci.packageManager].exec };
}

export function outputLines(ci) {
  const shards = Array.from({ length: ci.browserShards }, (_, i) => i + 1);
  return [
    `ci=${JSON.stringify(ci)}`,
    `shards=${JSON.stringify(shards)}`,
    `shardCount=${ci.browserShards}`,
    `nodeVersion=${ci.nodeVersion}`,
    `cache=${PACKAGE_MANAGERS[ci.packageManager].cache}`,
    `liveSiteUrl=${ci.liveSiteUrl}`,
  ];
}

export function envLines(ci) {
  return Object.entries(ci.buildEnv ?? {}).map(([k, v]) => `${k}=${v}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [mode, file] = process.argv.slice(2);
  try {
    const ci = readCiConfig(file);
    if (mode === "outputs") console.log(outputLines(ci).join("\n"));
    else if (mode === "build-env") console.log(envLines(ci).join("\n"));
    else throw new Error("usage: config.mjs outputs|build-env [file]");
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
