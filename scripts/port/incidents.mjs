const DAY_MS = 24 * 60 * 60 * 1000;

export const HEALTH_CHECK_INTERVAL_MINUTES = 15;

function isFixPullRequest(pr) {
  const labels = (pr.labels ?? []).map((l) => l.name ?? l);
  return labels.includes("fix") || /^fix(\(.+\))?!?:/i.test(pr.title ?? "");
}

export const HEALTH_KEY = "incident-key: production-health";

export function isChangeFailure({ pr, checksPassed, lastDeployAt }) {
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

export function minutesToRestore(failedAt, restoredAt) {
  return Math.max(
    0,
    Math.round((Date.parse(restoredAt) - Date.parse(failedAt)) / 60000),
  );
}

const queues = new WeakMap();

function serialised(github, task) {
  const previous = queues.get(github) ?? Promise.resolve();
  const next = previous.then(task, task);
  queues.set(
    github,
    next.catch(() => {}),
  );
  return next;
}

export function recordHealthCheck({
  github,
  owner,
  ok,
  reason = "",
  sha,
  source,
  now = new Date().toISOString(),
}) {
  return serialised(github, async () => {
    const open = await github.findOpenIncident(HEALTH_KEY);
    if (!ok) {
      if (open) return { action: "none", issue: open.number };
      const issue = await github.createIssue({
        title: `Incident: production health check failed (${source})`,
        labels: ["incident"],
        assignee: owner,
        body: [
          `First failure: ${now}`,
          `Live commit: ${sha ?? "unknown"}`,
          `Detected by: ${source}`,
          `Reason: ${reason}`,
          "",
          HEALTH_KEY,
        ].join("\n"),
      });
      return { action: "opened", issue };
    }
    if (!open) return { action: "none" };
    const failedAt = /First failure: (\S+)/.exec(open.body ?? "")?.[1];
    const timeToRestore = minutesToRestore(failedAt ?? open.createdAt, now);
    await github.comment(
      open.number,
      `Time to restore: ${timeToRestore} minutes (first failure ${failedAt ?? open.createdAt}, first passing check ${now}).`,
    );
    await github.closeIssue(open.number);
    return { action: "closed", issue: open.number, timeToRestore };
  });
}

export async function recordChangeFailure({ github, pr, deployUrl }) {
  await github.labelPullRequest(pr.number, "change-failure");
  await github.comment(
    pr.number,
    `Change failure: this fix was merged within 24 hours of the production deploy ${deployUrl}.`,
  );
  return { recorded: true };
}
