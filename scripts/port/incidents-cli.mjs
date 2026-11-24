import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { smokeCheck } from "../ci/smoke-check.mjs";
import {
  isChangeFailure,
  latestDeployBefore,
  recordChangeFailure,
  recordHealthCheck,
} from "./incidents.mjs";

const env = process.env;
const repo = env.GITHUB_REPOSITORY;
const gh = (args) => execFileSync("gh", args, { encoding: "utf8", env }).trim();

const github = {
  async findOpenIncident(key) {
    const out = gh([
      "issue",
      "list",
      "--label",
      "incident",
      "--state",
      "open",
      "--search",
      `"${key}" in:body`,
      "--json",
      "number,body,createdAt",
      "--jq",
      ".[0] // empty",
    ]);
    return out ? JSON.parse(out) : null;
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
  async closeIssue(number) {
    gh(["issue", "close", String(number)]);
  },
  async labelPullRequest(number, label) {
    gh(["pr", "edit", String(number), "--add-label", label]);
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
const log = (m) => console.log(m);

async function liveCommit(url) {
  try {
    const res = await fetch(new URL("/version.json", url).href);
    return (await res.json()).commit ?? null;
  } catch {
    return null;
  }
}

try {
  if (command === "health" || command === "smoke") {
    const url = env.LIVE_SITE_URL;
    const sha = command === "smoke" ? env.SHA : undefined;
    const result =
      command === "smoke"
        ? {
            ok: env.SMOKE_OUTCOME === "success",
            reason: `smoke check step ${env.SMOKE_OUTCOME}`,
          }
        : await smokeCheck({ url });
    const r = await recordHealthCheck({
      github,
      owner: env.INCIDENT_OWNER,
      ok: result.ok,
      reason: result.reason,
      sha: sha ?? (await liveCommit(url)),
      source:
        command === "smoke" ? "post-deploy smoke check" : "scheduled check",
    });
    log(`Health check ${result.ok ? "passed" : "FAILED"}: ${result.reason}`);
    log(`Incident: ${r.action}`);
    if (command === "smoke" && !result.ok) process.exitCode = 1;
  } else if (command === "fix-merged") {
    const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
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
    if (
      isChangeFailure({
        pr: { title: pr.title, labels: pr.labels, mergedAt: pr.merged_at },
        checksPassed: checks === "0",
        lastDeployAt: latest?.createdAt,
      })
    ) {
      await recordChangeFailure({
        github,
        pr: { number: pr.number },
        deployUrl: latest.url,
      });
      log("Recorded a change failure.");
    } else log("Not a change failure.");
  }
} catch (error) {
  console.log(error.message);
  process.exitCode = 1;
}
