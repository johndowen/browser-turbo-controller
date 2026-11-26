import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { readProjectConfig } from "../config/projectConfig.mjs";

const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")),
);

function git(cwd, ...args) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", env: cleanEnv });
  return { ok: r.status === 0, out: `${r.stdout}${r.stderr}`.trim() };
}

export function exportCheckout(root, ref, dir) {
  const sha = git(root, "rev-parse", "--verify", `${ref}^{commit}`);
  if (!sha.ok) return { ok: false, error: `git rev-parse ${ref} failed` };
  const clone = git(root, "clone", "--quiet", "--no-hardlinks", root, dir);
  if (!clone.ok) return { ok: false, error: `git clone failed: ${clone.out}` };
  const checkout = git(dir, "checkout", "--quiet", "--detach", sha.out);
  if (!checkout.ok)
    return { ok: false, error: `git checkout ${ref} failed: ${checkout.out}` };
  if (!existsSync(join(dir, ".git")))
    return { ok: false, error: "the export has no git metadata" };
  return { ok: true, sha: sha.out };
}

export const FAILURE_LINES =
  "(^[[:space:]]*(not ok|✖|×|FAIL )|AssertionError|Error:|fatal:|error TS|Found [0-9]+ error)";

export function stepsFor(config) {
  const { install, check, ci } = config.commands;
  return `
    git config --global --add safe.directory '*' 2>/dev/null
    installed=0
    for try in 1 2; do
      if ${install} > "$LOGS/install.log" 2>&1; then installed=1; break; fi
      echo "dependency install FAILED (attempt $try of 2)"
      tail -5 "$LOGS/install.log"
    done
    [ "$installed" = 1 ] || { echo "verify failed: dependency install failed twice, no test was run"; exit 1; }
    ${check} > "$LOGS/check.log" 2>&1; c=$?
    grep -E "Test Files|Tests |Found [0-9]+ warning|rror" "$LOGS/check.log" | tail -8
    if [ "$c" != 0 ]; then
      echo "Failing tests and errors:"
      grep -E '${FAILURE_LINES}' "$LOGS/check.log" | sort -u | head -40
    fi
    echo "check exit=$c"; [ "$c" = 0 ] || exit 1
    ${ci} > "$LOGS/ci.log" 2>&1; e=$?
    sed -n "/^CI checks:/,\\$p" "$LOGS/ci.log"
    if [ "$e" != 0 ]; then grep -E '${FAILURE_LINES}' "$LOGS/ci.log" | sort -u | head -40; fi
    echo "ci:all exit=$e"; exit $e
  `;
}

export const steps = stepsFor(readProjectConfig());
