#!/usr/bin/env bash
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SELF/common.sh"

git fetch -q origin
branch="$(git branch --show-current)"
[ -n "$branch" ] && [ "$branch" != "main" ] && [ "$branch" != "release" ] || { echo "refusing: ship from a feature branch, not main or release"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "refusing: uncommitted changes"; exit 1; }
git merge-base --is-ancestor origin/main HEAD || { echo "refusing: $branch is behind origin/main. Merge origin/main into $branch first."; exit 1; }
count="$(git rev-list --count origin/main..HEAD)"
[ "$count" -gt 0 ] || { echo "nothing to ship: $branch has no commits beyond origin/main"; exit 0; }
existing="$(gh pr list --head "$branch" --state open --json url --jq '.[0].url // empty')"
if [ -n "$existing" ]; then action="update the pull request $existing"; else action="open a pull request into main"; fi
echo "would push $count commit(s) from $branch ($(git rev-parse --short HEAD)) to origin/$branch and $action"
[ "${1:-}" = "--dry-run" ] && exit 0
git push origin "HEAD:refs/heads/$branch"
pr="$existing"
[ -n "$pr" ] || pr="$(gh pr create --base main --head "$branch" --title "$(git log -1 --format=%s origin/main..HEAD | sed 's/^RALPH: //')" --body "$(node "$SELF/../ci/pr-body.mjs" --build origin/main)")"
echo "$pr"
[ "${1:-}" = "--open-only" ] && exit 0
DOOR="$SELF/../ci/door.mjs"
POLL="${SHIP_POLL_SECONDS:-30}"
SHIP_CI_LIMIT_SECONDS="${SHIP_CI_LIMIT_SECONDS:-900}"
waited=0
notify() {
  echo "ship result: $1"
  if [ -n "${SHIP_NOTIFY_CMD:-}" ]; then "$SHIP_NOTIFY_CMD" "$1" || true
  elif command -v osascript >/dev/null 2>&1; then osascript -e "display notification \"$1\" with title \"Ship\"" || true
  elif command -v notify-send >/dev/null 2>&1; then notify-send "Ship" "$1" || true
  fi
}
while :; do
  checks="$(gh pr checks "$pr" --json name,bucket 2>/dev/null)" || true
  [ -n "$checks" ] || checks='[]'
  body="$(gh pr view "$pr" --json body --jq .body)"
  verdict="$(PR_BODY="$body" CHECKS_JSON="$checks" node "$DOOR" --decide origin/main)"
  echo "$verdict"
  case "$verdict" in
    merge:*) break ;;
    wait:*)
      if [ "$waited" -ge "$SHIP_CI_LIMIT_SECONDS" ]; then notify "timed out: CI is still running after ${SHIP_CI_LIMIT_SECONDS}s for $pr. Nothing merged. Run ship again once CI finishes."; exit 1; fi
      sleep "$POLL"; waited=$((waited + ${SHIP_TICK_SECONDS:-$POLL})) ;;
    block:*) notify "red: $pr. ${verdict#block: }"; exit 0 ;;
    *) notify "held: $pr. ${verdict#hold: }"; exit 0 ;;
  esac
done
gh pr merge "$pr" --merge
echo "merged $pr; waiting for the release and deploy"
sleep "${SHIP_SETTLE_SECONDS:-20}"
for wf in Release Deploy; do
  run="$(gh run list --workflow "$wf" --branch main --limit 1 --json databaseId --jq '.[0].databaseId // empty')"
  [ -n "$run" ] || continue
  gh run watch "$run" --exit-status >/dev/null || { echo "production check failed: the $wf run $run failed. Stopping."; notify "red: the $wf run $run failed after merging $pr"; exit 1; }
  echo "$wf run $run passed"
done
notify "merged: $pr, and the release and deploy passed"
