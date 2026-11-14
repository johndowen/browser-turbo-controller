#!/usr/bin/env bash
set -euo pipefail
branch="${1:?usage: scripts/new-worktree.sh feature/<name>}"
root="$(git rev-parse --show-toplevel)"
dir="$root-wt"
git fetch -q origin
git worktree add "$dir" -b "$branch" origin/main
(cd "$dir" && pnpm install --frozen-lockfile)
echo "worktree ready: $dir"
echo "Add that folder to the session's working directories before editing in it."
