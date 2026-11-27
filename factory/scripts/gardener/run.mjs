import { execFileSync, spawnSync } from "node:child_process";
import { deadCodeFindings } from "../dead-code/knip.mjs";
import { factoryFile } from "../packageRoot.mjs";
import {
  checkViolations,
  deadCodeViolations,
  planTickets,
  summary,
} from "./plan.mjs";

const fileTickets = process.argv.includes("--file-tickets");
const gh = (args) =>
  execFileSync("gh", args, { encoding: "utf8", maxBuffer: 1 << 26 });
const openIssues = (label) =>
  JSON.parse(
    gh([
      "issue",
      "list",
      "--state",
      "open",
      "--label",
      label,
      "--limit",
      "1000",
      "--json",
      "title",
    ]),
  );

const checks = spawnSync("node", [factoryFile("scripts/checks/run.mjs")], {
  encoding: "utf8",
});
const violations = [
  ...checkViolations(`${checks.stdout}\n${checks.stderr}`),
  ...deadCodeViolations(deadCodeFindings()),
];
for (const violation of violations) console.log(violation.title);

if (violations.length === 0) {
  console.log(summary(violations, { create: [], held: [] }));
} else if (!fileTickets) {
  console.log(
    `${violations.length} violation(s); run with --file-tickets to open tickets`,
  );
} else {
  const openTitles = [
    ...openIssues("gardener"),
    ...openIssues("dead-code"),
  ].map((issue) => issue.title);
  const humanOpen = openIssues("ready-for-human").length;
  const plan = planTickets(violations, openTitles, humanOpen);
  for (const ticket of plan.create) {
    const url = gh([
      "issue",
      "create",
      "--title",
      ticket.title,
      "--body",
      ticket.body,
      ...ticket.labels.flatMap((label) => ["--label", label]),
      "--assignee",
      process.env.GARDENER_ASSIGNEE ?? "@me",
    ]);
    console.log(`filed ${url.trim()}`);
  }
  console.log(summary(violations, plan));
}
