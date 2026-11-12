#!/usr/bin/env bash
# Runs check, build and the browser tests in a sandbox container, on a clean
# export of a ref (default HEAD) so nothing uncommitted or left over can hide a
# failure. Usage: verify.sh [ref]
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SELF/common.sh"

ref="${1:-HEAD}"
dir="$(mktemp -d "$HOME/verify-XXXXXX")"
trap 'rm -rf "$dir"' EXIT
git archive "$ref" | tar -x -C "$dir"
echo "verifying $(git rev-parse --short "$ref") in a container"
docker run --rm -v "$dir":/home/agent/workspace -w /home/agent/workspace \
  --entrypoint bash sandcastle:browser-turbo-controller -c '
    pnpm install --frozen-lockfile >/dev/null 2>&1 || { echo "install FAILED"; exit 1; }
    pnpm check > /tmp/check.log 2>&1; c=$?
    grep -E "Test Files|Tests |Found [0-9]+ warning|rror" /tmp/check.log | tail -8
    echo "check exit=$c"; [ "$c" = 0 ] || exit 1
    pnpm build >/dev/null 2>&1 && echo "build ok" || { echo "build FAILED"; exit 1; }
    pnpm test:e2e > /tmp/e2e.log 2>&1; e=$?
    tail -3 /tmp/e2e.log; echo "e2e exit=$e"; exit $e
  '
