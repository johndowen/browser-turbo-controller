import { execFileSync } from "node:child_process";
import {
  findingBody,
  findingsFromKnip,
  findingTitle,
  newFindings,
} from "./findings.mjs";

const fileTickets = process.argv.includes("--file-tickets");
const run = (cmd, args, options = {}) =>
  execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 26, ...options });

function knipReport() {
  try {
    return run("pnpm", [
      "exec",
      "knip",
      "--workspace",
      "packages/core",
      "--workspace",
      "packages/web",
      "--reporter",
      "json",
    ]);
  } catch (error) {
    if (error.stdout) return error.stdout;
    throw error;
  }
}

const findings = findingsFromKnip(JSON.parse(knipReport()));
for (const finding of findings) console.log(findingTitle(finding));
console.log(`${findings.length} finding(s)`);

if (fileTickets) {
  const open = JSON.parse(
    run("gh", [
      "issue",
      "list",
      "--state",
      "open",
      "--label",
      "dead-code",
      "--limit",
      "1000",
      "--json",
      "title",
    ]),
  ).map((issue) => issue.title);
  const fresh = newFindings(findings, open);
  for (const finding of fresh) {
    const url = run("gh", [
      "issue",
      "create",
      "--title",
      findingTitle(finding),
      "--body",
      findingBody(finding),
      "--label",
      "ready-for-agent",
      "--label",
      "dead-code",
      "--assignee",
      process.env.DEAD_CODE_ASSIGNEE ?? "@me",
    ]);
    console.log(`filed ${url.trim()}`);
  }
  console.log(
    `${fresh.length} new ticket(s), ${findings.length - fresh.length} already open`,
  );
}
