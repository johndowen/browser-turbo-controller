import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  latestDeployBefore,
  openIncident,
  recordRestore,
  shouldOpenForFix,
} from "./incidents.mjs";

const env = process.env;
const repo = env.GITHUB_REPOSITORY;
const gh = (args) => execFileSync("gh", args, { encoding: "utf8", env }).trim();

const github = {
  async findIssueByText(text) {
    const out = gh([
      "issue",
      "list",
      "--label",
      "incident",
      "--state",
      "all",
      "--search",
      `"${text}" in:body`,
      "--json",
      "number",
      "--jq",
      ".[0].number",
    ]);
    return out || null;
  },
  async createIssue({ title, labels, assignee, body }) {
    return gh([
      "issue",
      "create",
      "--title",
      title,
      "--body",
      body,
      "--assignee",
      assignee,
      ...labels.flatMap((l) => ["--label", l]),
    ]);
  },
  async comment(number, body) {
    gh(["issue", "comment", String(number), "--body", body]);
  },
};

function pipelineRuns() {
  const out = gh([
    "run",
    "list",
    "--repo",
    repo,
    "--workflow",
    "CI and deploy",
    "--branch",
    "main",
    "--event",
    "push",
    "--limit",
    "100",
    "--json",
    "databaseId,conclusion,createdAt,url",
  ]);
  return JSON.parse(out || "[]").map((r) => ({
    id: r.databaseId,
    conclusion: r.conclusion,
    createdAt: r.createdAt,
    url: r.url,
  }));
}

const command = process.argv[2];
const event = JSON.parse(
  readFileSync(env.GITHUB_EVENT_PATH ?? "/dev/null", "utf8") || "{}",
);
const log = (m) => console.log(m);

try {
  if (command === "failed-run") {
    const run = event.workflow_run;
    const r = await openIncident({
      github,
      owner: env.INCIDENT_OWNER,
      kind: "run",
      id: run.id,
      title: `Incident: ${run.name} failed on main`,
      url: run.html_url,
    });
    log(r.opened ? `Opened incident ${r.issue}` : "Incident already open");
  } else if (command === "fix-merged") {
    const pr = event.pull_request;
    const latest = latestDeployBefore(pipelineRuns(), pr.merged_at);
    const checks = gh([
      "pr",
      "view",
      String(pr.number),
      "--json",
      "statusCheckRollup",
      "--jq",
      '[.statusCheckRollup[] | select(.conclusion != "SUCCESS" and .conclusion != "SKIPPED" and .conclusion != "NEUTRAL")] | length',
    ]);
    const prData = {
      title: pr.title,
      labels: pr.labels,
      mergedAt: pr.merged_at,
    };
    if (
      shouldOpenForFix({
        pr: prData,
        checksPassed: checks === "0",
        lastDeployAt: latest?.createdAt,
      })
    ) {
      const r = await openIncident({
        github,
        owner: env.INCIDENT_OWNER,
        kind: "pr",
        id: pr.number,
        title: `Incident: fix #${pr.number} merged soon after a deploy`,
        url: latest.url,
      });
      log(r.opened ? `Opened incident ${r.issue}` : "Incident already open");
    } else log("Not an incident.");
  } else if (command === "closed") {
    const issue = event.issue;
    if (issue.labels.some((l) => l.name === "incident")) {
      const r = await recordRestore({
        github,
        issue: {
          number: issue.number,
          createdAt: issue.created_at,
          closedAt: issue.closed_at,
        },
      });
      log(`Time to restore: ${r.timeToRestore} minutes`);
    }
  }
} catch (error) {
  console.log(error.message);
  process.exitCode = 1;
}
