import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findingsFromKnip } from "./findings.mjs";

const repoRoot = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

export function deadCodeFindings(cwd = repoRoot) {
  let output;
  try {
    output = execFileSync(
      join(repoRoot, "node_modules", ".bin", "knip"),
      ["--reporter", "json"],
      { cwd, encoding: "utf8", maxBuffer: 1 << 26 },
    );
  } catch (error) {
    if (!error.stdout) throw error;
    output = error.stdout;
  }
  return findingsFromKnip(JSON.parse(output));
}
