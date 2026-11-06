#!/usr/bin/env bash
# Prints, as JSON, the open "ready-for-agent" tickets that have no open blockers.
# The spec issue (title starts with "Spec:") is a parent, not a ticket, so it is skipped.
set -euo pipefail
REPO="johndowen/browser-turbo-controller"
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
gh issue list -R "$REPO" --label ready-for-agent --state open --limit 200 \
  --json number,title,body,comments > "$tmp"

ok=""
for n in $(jq -r '.[] | select(.title | startswith("Spec:") | not) | .number' "$tmp"); do
  open_blockers=$(gh api "repos/$REPO/issues/$n/dependencies/blocked_by" \
    --jq '[.[] | select(.state == "open")] | length')
  if [ "$open_blockers" = "0" ]; then ok="$ok$n,"; fi
done

jq --argjson ok "[${ok%,}]" \
  '[.[] | select(.number as $n | $ok | index($n)) | {number, title, body, comments: [.comments[].body]}]' "$tmp"
