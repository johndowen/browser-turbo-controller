import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  findingLines,
  findingsFromKnip,
} from "../node_modules/@johndowen/software-factory/factory/scripts/dead-code/findings.mjs";

let output;
try {
  output = execFileSync("node_modules/.bin/knip", ["--reporter", "json"], {
    encoding: "utf8",
    maxBuffer: 1 << 26,
  });
} catch (error) {
  if (!error.stdout) throw error;
  output = error.stdout;
}
const findings = findingsFromKnip(JSON.parse(output));
for (const line of findingLines(findings, (file) => readFileSync(file, "utf8")))
  console.log(line);
console.log(`${findings.length} finding(s)`);
process.exit(findings.length > 0 ? 1 : 0);
