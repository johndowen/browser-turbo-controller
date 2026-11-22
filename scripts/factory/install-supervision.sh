#!/usr/bin/env bash
SELF="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "$SELF/common.sh"

entry="@reboot cd $(pwd -P) && scripts/factory/launch.sh --resume >/dev/null 2>&1"
if [ "${1:-}" = "--print" ]; then echo "$entry"; exit 0; fi
( crontab -l 2>/dev/null | grep -vF "scripts/factory/launch.sh --resume" || true; echo "$entry" ) | crontab -
echo "supervision resumes after a reboot: $entry"
