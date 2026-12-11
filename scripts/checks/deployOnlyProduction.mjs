import { workflowJobs } from "./deployInstall.mjs";

const PRODUCTION_FILE = ".github/workflows/ci.yml";
const PRODUCTION_JOB = "Cloudflare production";
const WRANGLER_WRITE =
  /wrangler\S*\s+(?:deploy|rollback|secret|versions\s+(?:deploy|upload|secret))\b/;

export function deployOnlyProductionProblems(files) {
  const problems = [];
  for (const [path, text] of files) {
    for (const job of workflowJobs(text)) {
      if (path === PRODUCTION_FILE && job.name === PRODUCTION_JOB) continue;
      const lines = job.body.split("\n");
      const writes = lines.some(
        (l) => WRANGLER_WRITE.test(l) && !/--dry-run\b/.test(l),
      );
      const action = /cloudflare\/wrangler-action/.test(job.body);
      if (writes || action)
        problems.push(
          `${path}: job "${job.name}" deploys the Worker or sets its secrets; only job "${PRODUCTION_JOB}" in ${PRODUCTION_FILE} may.`,
        );
    }
  }
  return problems;
}
