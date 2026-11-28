import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { factoryRel, projectFile } from "../packageRoot.mjs";

const projectConfig = projectFile(".gitleaks.toml");
const configArgs = existsSync(projectConfig) ? ["--config", projectConfig] : [];

const local = existsSync("./gitleaks") ? "./gitleaks" : "gitleaks";
const found = spawnSync(local, ["--version"], { stdio: "ignore" });
if (found.error) {
  console.error(
    `Secret scan: gitleaks is not installed. In CI it is downloaded by the job; in the sandbox it comes from the layers under ${factoryRel(".sandcastle/image")} (node ${factoryRel(".sandcastle/image/compose.mjs")} > Dockerfile) (or install it on the host).`,
  );
  process.exit(2);
}
const staged = process.argv.includes("--staged");
const shallow = staged
  ? ""
  : spawnSync("git", ["rev-parse", "--is-shallow-repository"], {
      encoding: "utf8",
    }).stdout.trim();
if (shallow === "true") {
  console.error(
    "Secret scan: this clone is shallow, so the full history cannot be scanned. Run: git fetch --unshallow",
  );
  process.exit(2);
}
const scan = spawnSync(
  local,
  [
    "git",
    ...(staged ? ["--staged"] : []),
    ...configArgs,
    "--redact",
    "--verbose",
    ".",
  ],
  {
    stdio: "inherit",
  },
);
process.exit(scan.status ?? 1);
