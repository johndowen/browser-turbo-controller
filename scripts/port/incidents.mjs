import { createClient, missingCredentials, redact } from "./client.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEPLOYMENT_BLUEPRINT = "githubDeployment";

export function isFixPullRequest(pr) {
  const labels = (pr.labels ?? []).map((l) => l.name ?? l);
  return labels.includes("fix") || /^fix(\(.+\))?!?:/i.test(pr.title ?? "");
}

export function incidentKey(kind, id) {
  return `incident-key: ${kind}-${id}`;
}

export function shouldOpenForFix({ pr, checksPassed, lastDeployAt }) {
  if (!pr.mergedAt || !checksPassed || !lastDeployAt) return false;
  if (!isFixPullRequest(pr)) return false;
  const gap = Date.parse(pr.mergedAt) - Date.parse(lastDeployAt);
  return gap >= 0 && gap <= DAY_MS;
}

export async function openIncident({
  github,
  owner,
  kind,
  id,
  title,
  deployment,
  url,
}) {
  const key = incidentKey(kind, id);
  const existing = await github.findIssueByText(key);
  if (existing) return { opened: false, issue: existing };
  const issue = await github.createIssue({
    title,
    labels: ["incident"],
    assignee: owner,
    body: [
      url ? `Source: ${url}` : "",
      `Deployment: ${deployment ?? "unknown"}`,
      "",
      key,
    ]
      .filter((line, i) => line || i === 2)
      .join("\n"),
  });
  return { opened: true, issue };
}

export function minutesToRestore(createdAt, closedAt) {
  return Math.max(
    0,
    Math.round((Date.parse(closedAt) - Date.parse(createdAt)) / 60000),
  );
}

export function deploymentFromBody(body) {
  return /^Deployment: (\S+)$/m.exec(body ?? "")?.[1];
}

export async function recordRestore({ client, issue }) {
  const deployment = deploymentFromBody(issue.body);
  if (!deployment || deployment === "unknown") return { recorded: false };
  const timeToRestore = minutesToRestore(issue.createdAt, issue.closedAt);
  await client.call(
    "PATCH",
    `/blueprints/${DEPLOYMENT_BLUEPRINT}/entities/${deployment}`,
    { properties: { timeToRestore, restoredAt: issue.closedAt } },
  );
  return { recorded: true, timeToRestore };
}

export async function reportDeployment({
  env,
  deployment,
  result,
  fetchImpl,
  log,
}) {
  const missing = missingCredentials(env);
  if (missing.length) {
    log(`Port deploy report skipped: ${missing.join(", ")} not set.`);
    return { reported: false };
  }
  try {
    const client = createClient(env, fetchImpl);
    await client.call(
      "PATCH",
      `/blueprints/${DEPLOYMENT_BLUEPRINT}/entities/${deployment}`,
      { properties: { status: result } },
    );
    return { reported: true };
  } catch (error) {
    log(`Port deploy report failed: ${redact(error.message, env)}`);
    return { reported: false };
  }
}
