import { readFileSync } from "node:fs";
import { findingLines } from "./findings.mjs";
import { deadCodeFindings } from "./knip.mjs";

const findings = deadCodeFindings();
for (const line of findingLines(findings, (file) => readFileSync(file, "utf8")))
  console.log(line);
console.log(`${findings.length} finding(s)`);
process.exit(findings.length > 0 ? 1 : 0);
