#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
exec pnpm --silent exec tsx .sandcastle/ready-issues.ts "$@"
