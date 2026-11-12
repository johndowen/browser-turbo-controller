# Shared setup for the factory commands. They run inside WSL2, in the clone on
# the Linux filesystem, never in the Windows checkout.
set -euo pipefail
export NVM_DIR="$HOME/.nvm"
if [ -s "$NVM_DIR/nvm.sh" ]; then . "$NVM_DIR/nvm.sh" >/dev/null 2>&1 && nvm use 22 >/dev/null 2>&1 || true; fi
CLONE="${FACTORY_CLONE:-$HOME/projects/browser-turbo-controller}"
cd "$CLONE"
