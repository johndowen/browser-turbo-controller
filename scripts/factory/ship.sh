#!/usr/bin/env bash
# Pushes the clone's current branch to main, only as a fast-forward, without
# switching branches. Usage: ship.sh [--dry-run]
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SELF/common.sh"

git fetch -q origin
branch="$(git branch --show-current)"
[ -z "$(git status --porcelain)" ] || { echo "refusing: uncommitted changes"; exit 1; }
git merge-base --is-ancestor origin/main HEAD || { echo "refusing: not a fast-forward of origin/main. Merge origin/main into $branch first."; exit 1; }
count="$(git rev-list --count origin/main..HEAD)"
[ "$count" -gt 0 ] || { echo "nothing to ship: $branch has no commits beyond origin/main"; exit 0; }
echo "would push $count commit(s) from $branch ($(git rev-parse --short HEAD)) to main"
[ "${1:-}" = "--dry-run" ] && exit 0
git push origin HEAD:main
