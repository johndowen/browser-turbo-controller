#!/usr/bin/env bash
set -euo pipefail
branch="${1:?usage: scripts/new-worktree.sh feature/<name> | security/<name>}"
case "$branch" in
  feature/?* | security/?*) ;;
  *) echo "usage: scripts/new-worktree.sh feature/<name> | security/<name>" >&2; exit 1 ;;
esac
root="$(git rev-parse --show-toplevel)"
dir="$root-wt"
git fetch -q origin
git worktree add "$dir" -b "$branch" origin/main
(cd "$dir" && pnpm install --frozen-lockfile)
gh label create "branch:$branch" --color 5319e7 --description "Tickets built on $branch" --force >/dev/null || true
echo "group named: branch:$branch. Group its tickets with: scripts/factory/group.sh $branch <ticket numbers>"
echo "worktree ready: $dir"
echo "Add that folder to the session's working directories before editing in it."
