#!/usr/bin/env bash
set -euo pipefail
branch="${1:?usage: scripts/new-worktree.sh feature/<name> | security/<name>}"
case "$branch" in
  feature/?* | security/?*) ;;
  *) echo "usage: scripts/new-worktree.sh feature/<name> | security/<name>" >&2; exit 1 ;;
esac
if ! command -v pnpm >/dev/null 2>&1; then
  corepack enable pnpm >/dev/null 2>&1 || true
fi
if ! command -v pnpm >/dev/null 2>&1; then
  echo "pnpm is not installed. Run: corepack enable pnpm   (Node 22 ships corepack; or: npm install -g corepack && corepack enable pnpm). Then run this script again." >&2
  exit 1
fi
root="$(git rev-parse --show-toplevel)"
dir="$root-wt"
git fetch -q origin
git worktree add "$dir" -b "$branch" origin/main
(cd "$dir" && pnpm install --frozen-lockfile)
gh label create "branch:$branch" --color 5319e7 --description "Tickets built on $branch" --force >/dev/null || true
echo "group named: branch:$branch. Group its tickets with: scripts/factory/group.sh $branch <ticket numbers>"
echo "worktree ready: $dir"
echo "Add that folder to the session's working directories before editing in it."
