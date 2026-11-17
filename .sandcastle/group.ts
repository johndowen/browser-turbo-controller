import { execFileSync } from "node:child_process";
import { groupingRefusal, groupLabel, groupsOf } from "./grouping.ts";

const [branch, ...numbers] = process.argv.slice(2);
if (!branch || numbers.length === 0) {
  console.error("usage: scripts/factory/group.sh <feature/name> <ticket>...");
  process.exit(1);
}
const refusal = groupingRefusal(branch);
if (refusal) {
  console.error(refusal);
  process.exit(1);
}
const gh = (...args: string[]) =>
  execFileSync("gh", args, { encoding: "utf8" });
gh(
  "label",
  "create",
  groupLabel(branch),
  "--color",
  "5319e7",
  "--description",
  `Tickets built on ${branch}`,
  "--force",
);
let failed = false;
for (const number of numbers) {
  const labels = (
    JSON.parse(gh("issue", "view", number, "--json", "labels")) as {
      labels: { name: string }[];
    }
  ).labels.map((l) => l.name);
  const other = groupsOf(labels).filter((g) => g !== branch);
  if (other.length > 0) {
    console.error(
      `#${number} is already grouped to ${other.join(", ")}. A ticket belongs to at most one branch; remove that label first.`,
    );
    failed = true;
    continue;
  }
  gh("issue", "edit", number, "--add-label", groupLabel(branch));
  console.log(`#${number} grouped to ${branch}`);
}
process.exit(failed ? 1 : 0);
