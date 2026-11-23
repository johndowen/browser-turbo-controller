import { cloneDir, currentBranch, git } from "./lib.mjs";

export async function sync({ out }) {
  const root = cloneDir();
  const branch = currentBranch(root);
  if (!branch || branch === "main" || branch === "release") {
    return {
      ok: false,
      error: "refusing: sync runs on a feature branch, not main or release.",
    };
  }
  if (git(root, "status", "--porcelain").stdout) {
    return {
      ok: false,
      error: "refusing: uncommitted changes. Commit or stash them first.",
    };
  }
  git(root, "fetch", "-q", "origin");
  if (git(root, "merge-base", "--is-ancestor", "origin/main", "HEAD").ok) {
    out(`${branch} is up to date with origin/main.`);
    return { ok: true, data: { branch, merged: false, conflicts: [] } };
  }
  const merged = git(root, "merge", "--no-edit", "origin/main");
  if (merged.ok) {
    out(`merged origin/main into ${branch}.`);
    return { ok: true, data: { branch, merged: true, conflicts: [] } };
  }
  const conflicts = git(root, "diff", "--name-only", "--diff-filter=U")
    .stdout.split("\n")
    .filter(Boolean);
  git(root, "merge", "--abort");
  return {
    ok: false,
    error: `merging origin/main into ${branch} conflicts in: ${conflicts.join(", ")}. Nothing was changed; resolve it by hand with git merge origin/main.`,
    data: { branch, merged: false, conflicts },
  };
}
