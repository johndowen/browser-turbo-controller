import { execFileSync, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { scopeOfFiles } from "./scope.mjs";

export function precommitCommands(files) {
  const scope = scopeOfFiles(files);
  const commands = ["pnpm typecheck", "pnpm lint", "pnpm dead-code"];
  if (scope.factory) commands.push("pnpm test:factory", "pnpm check:repo");
  if (scope.app) commands.push("pnpm test:coverage");
  return commands;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const staged = execFileSync(
    "git",
    ["diff", "--cached", "--name-only", "--diff-filter=ACMRD"],
    { encoding: "utf8" },
  )
    .split("\n")
    .filter(Boolean);
  for (const command of precommitCommands(staged)) {
    console.log(`> ${command}`);
    const r = spawnSync(command, { shell: true, stdio: "inherit" });
    if (r.status !== 0) process.exit(r.status ?? 1);
  }
}
