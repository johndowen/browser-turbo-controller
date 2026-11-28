import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { projectFile } from "../packageRoot.mjs";
import { findingsFromKnip } from "./findings.mjs";

const repoRoot = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

export function knipBinary() {
  const inProject = projectFile("node_modules", ".bin", "knip");
  return existsSync(inProject)
    ? inProject
    : join(repoRoot, "node_modules", ".bin", "knip");
}

export function deadCodeFindings(cwd = repoRoot) {
  let output;
  try {
    output = execFileSync(knipBinary(), ["--reporter", "json"], {
      cwd,
      encoding: "utf8",
      maxBuffer: 1 << 26,
    });
  } catch (error) {
    if (!error.stdout) throw error;
    output = error.stdout;
  }
  return findingsFromKnip(JSON.parse(output));
}
