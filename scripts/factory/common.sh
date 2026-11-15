set -euo pipefail
export NVM_DIR="$HOME/.nvm"
if [ -s "$NVM_DIR/nvm.sh" ]; then . "$NVM_DIR/nvm.sh" >/dev/null 2>&1 && nvm use 22 >/dev/null 2>&1 || true; fi
if [ "$(uname -s)" = "Darwin" ]; then
  default_clone="$(git -C "$SELF" rev-parse --show-toplevel)"
else
  default_clone="$HOME/projects/browser-turbo-controller"
fi
CLONE="${FACTORY_CLONE:-$default_clone}"
cd "$CLONE"
sandbox_kind() { pnpm --silent exec tsx .sandcastle/sandbox-kind.ts; }
