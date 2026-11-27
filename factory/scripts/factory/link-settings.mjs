import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, symlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SETTINGS_FILES = [".sandcastle/.env", ".sandcastle/factory.env"];

export function repoRoot(cwd = process.cwd()) {
  const out = spawnSync("git", ["rev-parse", "--show-toplevel"], {
    cwd,
    encoding: "utf8",
  });
  return out.status === 0 ? out.stdout.trim() : resolve(cwd);
}

export function settingsPath(file, root = repoRoot()) {
  if (!SETTINGS_FILES.includes(file)) {
    throw new Error(`${file} is not a settings file`);
  }
  return join(root, file);
}

const present = (path) => {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
};

export function linkSettings(worktree, main) {
  if (resolve(worktree) === resolve(main)) return [];
  const linked = [];
  for (const file of SETTINGS_FILES) {
    const source = join(main, file);
    const target = join(worktree, file);
    if (!existsSync(source) || present(target)) continue;
    mkdirSync(dirname(target), { recursive: true });
    symlinkSync(source, target);
    linked.push(file);
  }
  return linked;
}

export function mainCheckout(cwd) {
  const out = spawnSync(
    "git",
    ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    { cwd, encoding: "utf8" },
  );
  return out.status === 0 ? dirname(out.stdout.trim()) : null;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const worktree = spawnSync("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  }).stdout.trim();
  const main = worktree && mainCheckout(worktree);
  if (main) {
    for (const file of linkSettings(worktree, main)) {
      console.log(`linked ${file} to ${join(main, file)}`);
    }
  }
}
