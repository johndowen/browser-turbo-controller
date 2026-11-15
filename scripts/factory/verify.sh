#!/usr/bin/env bash
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SELF/common.sh"

ref="${1:-HEAD}"
kind="$(sandbox_kind)"
if [ "$kind" = "docker" ]; then base="$HOME"; else base="${TMPDIR:-/tmp}"; fi
dir="$(mktemp -d "$base/verify-XXXXXX")"
trap 'rm -rf "$dir"' EXIT
git archive "$ref" | tar -x -C "$dir"
steps='
    pnpm install --frozen-lockfile >/dev/null 2>&1 || { echo "install FAILED"; exit 1; }
    pnpm check > "$LOGS/check.log" 2>&1; c=$?
    grep -E "Test Files|Tests |Found [0-9]+ warning|rror" "$LOGS/check.log" | tail -8
    echo "check exit=$c"; [ "$c" = 0 ] || exit 1
    pnpm ci:all --skip secrets > "$LOGS/ci.log" 2>&1; e=$?
    sed -n "/^CI checks:/,\$p" "$LOGS/ci.log"; echo "ci:all exit=$e"; exit $e
  '
echo "secret scan over the full history"
if [ "$kind" = "docker" ] && ! command -v gitleaks >/dev/null 2>&1 && [ ! -x ./gitleaks ]; then
  tools="$(mktemp -d "${TMPDIR:-/tmp}/verify-tools-XXXXXX")"
  trap 'rm -rf "$dir" "$tools"' EXIT
  docker run --rm --entrypoint cat sandcastle:browser-turbo-controller /usr/local/bin/gitleaks > "$tools/gitleaks" \
    && chmod +x "$tools/gitleaks" && export PATH="$tools:$PATH"
fi
node scripts/ci/secret-scan.mjs || exit 1
if [ "$kind" = "docker" ]; then
  echo "verifying $(git rev-parse --short "$ref") in a container"
  docker run --rm -v "$dir":/home/agent/workspace -w /home/agent/workspace \
    -e LOGS=/tmp --entrypoint bash sandcastle:browser-turbo-controller -c "$steps"
else
  echo "verifying $(git rev-parse --short "$ref") on this machine, in a clean export"
  logs="$(mktemp -d "${TMPDIR:-/tmp}/verify-logs-XXXXXX")"
  port="$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')"
  (cd "$dir" && LOGS="$logs" E2E_PORT="$port" bash -c "$steps")
fi
