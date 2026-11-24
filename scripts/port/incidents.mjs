const DAY_MS = 24 * 60 * 60 * 1000;

function isFixPullRequest(pr) {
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

export function latestDeployBefore(runs, mergedAt) {
  const before = runs
    .filter(
      (r) =>
        r.conclusion === "success" &&
        Date.parse(r.createdAt) <= Date.parse(mergedAt),
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return before[0] ?? null;
}

export async function openIncident({ github, owner, kind, id, title, url }) {
  const key = incidentKey(kind, id);
  const existing = await github.findIssueByText(key);
  if (existing) return { opened: false, issue: existing };
  const issue = await github.createIssue({
    title,
    labels: ["incident"],
    assignee: owner,
    body: [`Source: ${url}`, "", key].join("\n"),
  });
  return { opened: true, issue };
}

export function minutesToRestore(createdAt, closedAt) {
  return Math.max(
    0,
    Math.round((Date.parse(closedAt) - Date.parse(createdAt)) / 60000),
  );
}

export async function recordRestore({ github, issue }) {
  const timeToRestore = minutesToRestore(issue.createdAt, issue.closedAt);
  await github.comment(
    issue.number,
    `Time to restore: ${timeToRestore} minutes (failure ${issue.createdAt}, closed ${issue.closedAt}).`,
  );
  return { recorded: true, timeToRestore };
}
