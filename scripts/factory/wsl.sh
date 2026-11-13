#!/usr/bin/env bash
set -euo pipefail
cmd="${1:?usage: scripts/factory/wsl.sh <status|launch|verify|ship> [args]}"
shift
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="$(cygpath -m "$here/$cmd.sh" | sed -E 's#^([A-Za-z]):#/mnt/\L\1#')"
MSYS_NO_PATHCONV=1 wsl.exe -d Ubuntu -- bash "$script" "$@"
