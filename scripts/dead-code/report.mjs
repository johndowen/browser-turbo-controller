import { findingTitle } from "./findings.mjs";
import { deadCodeFindings } from "./knip.mjs";

const findings = deadCodeFindings();
for (const finding of findings) console.log(findingTitle(finding));
console.log(`${findings.length} finding(s)`);
