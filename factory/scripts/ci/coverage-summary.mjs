import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

for (const dir of process.argv.slice(2)) {
  const file = resolve(dir, "coverage/coverage-summary.json");
  if (!existsSync(file)) continue;
  const total = JSON.parse(readFileSync(file, "utf8")).total;
  console.log(`### Coverage: ${dir.split("/").pop()}`);
  console.log("| Metric | Covered |");
  console.log("|---|---|");
  for (const k of ["lines", "statements", "functions", "branches"])
    console.log(
      `| ${k} | ${total[k].pct}% (${total[k].covered}/${total[k].total}) |`,
    );
}
