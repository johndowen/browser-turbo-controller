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
branch_slug() { node -e 'import("./scripts/factory/verdict.mjs").then((m) => console.log(m.logSlug(process.argv[1])))' "$(git branch --show-current)"; }
latest_log() {
  local slug d="[0-9]"
  slug="$(branch_slug)"
  ls -t "$HOME"/sandcastle-run-"$slug"-$d$d$d$d$d$d$d$d-$d$d$d$d$d$d.log 2>/dev/null | head -1 || true
}
loop_running() {
  local pid cwd
  for pid in $(pgrep -f 'tsx .sandcastle/(main|supervise).ts' || true); do
    if [ -e "/proc/$pid/cwd" ]; then cwd="$(readlink "/proc/$pid/cwd" 2>/dev/null || true)"
    else cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' || true)"; fi
    if [ "$cwd" = "$(pwd -P)" ]; then return 0; fi
  done
  return 1
}
verdict_line() {
  local log="$1" state="stopped" pr=""
  if loop_running; then state="running"; fi
  pr="$(gh pr list --head "$(git branch --show-current)" --state all --json url --jq '.[0].url // empty' 2>/dev/null || true)"
  node scripts/factory/verdict.mjs "$log" "$state" "$pr"
}
