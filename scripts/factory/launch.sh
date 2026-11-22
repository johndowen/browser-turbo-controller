#!/usr/bin/env bash
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SELF/common.sh"

corepack enable >/dev/null 2>&1 || true
pnpm install --frozen-lockfile >/dev/null
if [ "${1:-}" = "--resume" ]; then
  until docker info >/dev/null 2>&1 || [ "$(sandbox_kind || true)" != "docker" ]; do sleep 10; done
  if loop_running; then exit 0; fi
fi
log="$HOME/sandcastle-run-$(branch_slug)-$(date +%Y%m%d-%H%M%S).log"
if command -v setsid >/dev/null; then
  setsid nohup pnpm run supervise >"$log" 2>&1 </dev/null &
else
  nohup perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV or die "exec: $!"' \
    caffeinate -i pnpm run supervise >"$log" 2>&1 </dev/null &
fi
sleep 20
echo "log: $log"
grep -vE '^\s+at ' "$log" | cut -c1-200 | tail -12
if loop_running; then echo "loop: RUNNING"; else echo "loop: stopped (see the log above)"; fi
verdict_line "$log"
exit 0
