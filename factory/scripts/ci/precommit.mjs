import { execFileSync, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import {
  precommitCommands as commandsFor,
  readProjectConfig,
} from "../config/projectConfig.mjs";
import { scopeOfFiles } from "./scope.mjs";

export function precommitCommands(files, config = readProjectConfig()) {
  return commandsFor(config, scopeOfFiles(files));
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
