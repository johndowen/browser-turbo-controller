#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec pnpm --silent exec tsx "$here/ready-issues.ts" "$@"
