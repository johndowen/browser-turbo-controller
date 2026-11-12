#!/usr/bin/env bash
# One look at the factory: the clone's branch, whether the loop is running, its
# latest log, and the tickets the loop would pick up next.
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SELF/common.sh"

git fetch -q origin
echo "branch: $(git branch --show-current)   uncommitted files: $(git status --porcelain | wc -l)"
echo "against origin/main: ahead $(git rev-list --count origin/main..HEAD), behind $(git rev-list --count HEAD..origin/main)"
humans="$(gh issue list --label ready-for-human --state open --limit 200 --json number --jq length)"
if [ "$humans" -gt 5 ]; then echo "human queue: $humans of 5 (OVER the limit)"; else echo "human queue: $humans of 5"; fi
if pgrep -f 'tsx .sandcastle/main.ts' >/dev/null; then echo "loop: RUNNING"; else echo "loop: not running"; fi
echo "containers:"
docker ps --format '  {{.Names}}  {{.Status}}'
log="$(ls -t "$HOME"/sandcastle-run-*.log 2>/dev/null | head -1 || true)"
if [ -n "$log" ]; then
  echo "latest log: $log"
  grep -vE '^\s+at ' "$log" | cut -c1-200 | tail -12
fi
repo="$(gh repo view --json nameWithOwner --jq .nameWithOwner)"
echo "the loop would pick up:"
for n in $(gh issue list --label ready-for-agent --state open --limit 200 --json number,title --jq '.[] | select(.title | startswith("Spec:") | not) | .number'); do
  open="$(gh api "repos/$repo/issues/$n/dependencies/blocked_by" --jq '[.[] | select(.state == "open")] | length')"
  if [ "$open" = "0" ]; then echo "  #$n $(gh issue view "$n" --json title --jq .title)"; fi
done
exit 0
