import { execFileSync } from "node:child_process";
import { findingsFromKnip } from "./findings.mjs";

export function deadCodeFindings() {
  let output;
  try {
    output = execFileSync(
      "pnpm",
      [
        "exec",
        "knip",
        "--workspace",
        "packages/core",
        "--workspace",
        "packages/web",
        "--reporter",
        "json",
      ],
      { encoding: "utf8", maxBuffer: 1 << 26 },
    );
  } catch (error) {
    if (!error.stdout) throw error;
    output = error.stdout;
  }
  return findingsFromKnip(JSON.parse(output));
}
