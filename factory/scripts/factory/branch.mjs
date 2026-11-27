import { existsSync } from "node:fs";
import { cloneDir, git, pnpmRun, sh } from "../../../scripts/factory/lib.mjs";

function branchName(input) {
  if (!input) return { error: "usage: factory branch <name>" };
  const name = input.replace(/^feature\//, "");
  if (input === "main") {
    return { error: `refusing: ${input} is not a feature branch.` };
  }
  if (/^security\//.test(input)) {
    return {
      error: `refusing: ${input} is a security lane. Run: factory branch --security <name>.`,
    };
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) {
    return { error: `refusing: "${input}" is not a usable branch name.` };
  }
  return { name };
}

export async function branch({ args, out }) {
  const security = args.includes("--security");
  const input = args.find((a) => !a.startsWith("--"));
  const root = cloneDir();
  let target;
  if (security) {
    if (!input)
      return { ok: false, error: "usage: factory branch --security <name>" };
    target = `security/${input.replace(/^security\//, "")}`;
  } else {
    const parsed = branchName(input);
    if (parsed.error) return { ok: false, error: parsed.error };
    target = `feature/${parsed.name}`;
  }
  if (git(root, "rev-parse", "--verify", "-q", `refs/heads/${target}`).ok) {
    return { ok: false, error: `refusing: ${target} already exists.` };
  }
  const dir = `${root}-wt`;
  if (existsSync(dir)) {
    return {
      ok: false,
      error: `refusing: the worktree folder ${dir} already exists. Remove it first (git worktree remove ${dir}).`,
    };
  }
  git(root, "fetch", "-q", "origin");
  const base = git(root, "rev-parse", "--verify", "-q", "origin/main").ok
    ? "origin/main"
    : "main";
  const added = git(root, "worktree", "add", dir, "-b", target, base);
  if (!added.ok)
    return { ok: false, error: `git worktree add failed: ${added.stderr}` };
  if (process.env.FACTORY_SKIP_INSTALL !== "1") {
    const install = pnpmRun(dir, ["install", "--frozen-lockfile"]);
    if (!install.ok) {
      return {
        ok: false,
        error: `the worktree is at ${dir} but pnpm install failed: ${install.stderr.split("\n").at(-1)}. Run: corepack enable pnpm`,
      };
    }
  }
  if (process.env.FACTORY_SKIP_LABEL !== "1") {
    sh("gh", [
      "label",
      "create",
      `branch:${target}`,
      "--color",
      "5319e7",
      "--description",
      `Tickets built on ${target}`,
      "--force",
    ]);
  }
  out(
    `group named: branch:${target}. Group its tickets with: factory group ${target} <ticket numbers>`,
  );
  out(`worktree ready: ${dir}`);
  out(
    "Add that folder to the session's working directories before editing in it.",
  );
  return { ok: true, data: { branch: target, worktree: dir, base } };
}
