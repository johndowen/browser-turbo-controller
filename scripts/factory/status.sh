#!/usr/bin/env bash
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SELF/common.sh"

pnpm --silent exec tsx .sandcastle/notify.ts --last || true
log="$(latest_log)"
verdict_line "$log"
git fetch -q origin
kind="$(sandbox_kind || echo "invalid")"
echo "branch: $(git branch --show-current)   uncommitted files: $(git status --porcelain | wc -l | tr -d ' ')   sandbox: $kind"
pnpm --silent exec tsx .sandcastle/branchPullRequest.ts || true
pnpm --silent exec tsx .sandcastle/prWatch.ts --status || true
echo "against origin/main: ahead $(git rev-list --count origin/main..HEAD), behind $(git rev-list --count HEAD..origin/main)"
humans="$(gh issue list --label ready-for-human --assignee @me --state open --limit 200 --json number --jq length)"
limit="$(node --input-type=module -e 'import { humanLimit } from "./scripts/gardener/plan.mjs"; console.log(humanLimit)')"
if [ "$humans" -gt "$limit" ]; then echo "your human queue: $humans of $limit (OVER the limit)"; else echo "your human queue: $humans of $limit"; fi
if loop_running; then echo "loop: RUNNING"; else echo "loop: not running"; fi
pnpm --silent exec tsx .sandcastle/supervise.ts --status || true
pnpm --silent exec tsx .sandcastle/concurrency.ts --status || true
if [ "$kind" = "docker" ]; then
  echo "containers:"
  docker ps --format '  {{.Names}}  {{.Status}}'
fi
if [ -n "$log" ]; then
  echo "latest log: $log"
  grep -vE '^\s+at ' "$log" | cut -c1-200 | tail -12
  echo "verdicts:"
  grep -E '^verdict #' "$log" | cut -c1-200 | tail -10
fi
pnpm --silent exec tsx .sandcastle/ready-issues.ts --status || echo "(could not list tickets; see the line above)"
exit 0
