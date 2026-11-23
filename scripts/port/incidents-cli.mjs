import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createClient, redact } from "./client.mjs";
import {
  openIncident,
  recordRestore,
  reportDeployment,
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
};

function productionDeployment(sha) {
  const out = gh([
    "api",
    `repos/${repo}/deployments?environment=production&sha=${sha}&per_page=1`,
    "--jq",
    ".[0] | [.id, .created_at] | @tsv",
  ]);
  const [id, createdAt] = out.split("\t");
  return id ? { id, createdAt } : null;
}

const command = process.argv[2];
const event = JSON.parse(
  readFileSync(env.GITHUB_EVENT_PATH ?? "/dev/null", "utf8") || "{}",
);
const log = (m) => console.log(m);

try {
  if (command === "report") {
    const found = productionDeployment(env.GITHUB_SHA);
    await reportDeployment({
      env,
      deployment: found?.id,
      result: env.DEPLOY_RESULT,
      log,
    });
  } else if (command === "failed-run") {
    const run = event.workflow_run;
    const found = productionDeployment(run.head_sha);
    const r = await openIncident({
      github,
      owner: env.INCIDENT_OWNER,
      kind: "run",
      id: run.id,
      title: `Incident: ${run.name} failed on main`,
      deployment: found?.id,
      url: run.html_url,
    });
    log(r.opened ? `Opened incident ${r.issue}` : "Incident already open");
  } else if (command === "fix-merged") {
    const pr = event.pull_request;
    const latest = gh([
      "api",
      `repos/${repo}/deployments?environment=production&per_page=1`,
      "--jq",
      ".[0] | [.id, .created_at] | @tsv",
    ]).split("\t");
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
        lastDeployAt: latest[1],
      })
    ) {
      const r = await openIncident({
        github,
        owner: env.INCIDENT_OWNER,
        kind: "pr",
        id: pr.number,
        title: `Incident: fix #${pr.number} merged soon after a deploy`,
        deployment: latest[0],
        url: pr.html_url,
      });
      log(r.opened ? `Opened incident ${r.issue}` : "Incident already open");
    } else log("Not an incident.");
  } else if (command === "closed") {
    const issue = event.issue;
    if (issue.labels.some((l) => l.name === "incident")) {
      const client = createClient(env);
      const r = await recordRestore({
        client,
        issue: {
          body: issue.body,
          createdAt: issue.created_at,
          closedAt: issue.closed_at,
        },
      });
      log(
        r.recorded
          ? `Time to restore: ${r.timeToRestore} minutes`
          : "No deployment to update.",
      );
    }
  }
} catch (error) {
  console.log(redact(error.message, env));
  if (command !== "report") process.exitCode = 1;
}
