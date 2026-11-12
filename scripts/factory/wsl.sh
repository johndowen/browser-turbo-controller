#!/usr/bin/env bash
# Runs a factory command in WSL2 from Git Bash on Windows, so the quoting
# problems of an inline `wsl.exe -- bash -c '...'` never come up.
# Usage: scripts/factory/wsl.sh <status|launch|verify|ship> [args]
set -euo pipefail
cmd="${1:?usage: scripts/factory/wsl.sh <status|launch|verify|ship> [args]}"
shift
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="$(cygpath -m "$here/$cmd.sh" | sed -E 's#^([A-Za-z]):#/mnt/\L\1#')"
MSYS_NO_PATHCONV=1 wsl.exe -d Ubuntu -- bash "$script" "$@"
