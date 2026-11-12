#!/usr/bin/env bash
# Starts the loop detached, so a closed shell does not orphan its containers.
# The loop stops with a plain "preflight:" line when something is wrong.
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SELF/common.sh"

corepack enable >/dev/null 2>&1 || true
pnpm install --frozen-lockfile >/dev/null
log="$HOME/sandcastle-run-$(date +%Y%m%d-%H%M%S).log"
setsid nohup pnpm run sandcastle >"$log" 2>&1 </dev/null &
sleep 20
echo "log: $log"
grep -vE '^\s+at ' "$log" | cut -c1-200 | tail -12
if pgrep -f 'tsx .sandcastle/main.ts' >/dev/null; then echo "loop: RUNNING"; else echo "loop: stopped (see the log above)"; fi
exit 0
