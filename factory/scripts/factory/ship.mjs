import { fileURLToPath } from "node:url";
import { factoryFile } from "../packageRoot.mjs";
import { cloneDir, currentBranch, git, sh, tsxRun } from "./lib.mjs";

const door = fileURLToPath(new URL("../ci/door.mjs", import.meta.url));
const prBody = fileURLToPath(new URL("../ci/pr-body.mjs", import.meta.url));
const sleep = (seconds) => new Promise((r) => setTimeout(r, seconds * 1000));

export async function ship({ args, out }) {
  const root = cloneDir();
  git(root, "fetch", "-q", "origin");
  const branch = currentBranch(root);
  if (!branch || branch === "main") {
    return {
      ok: false,
      error: "refusing: ship from a feature branch, not main",
    };
  }
  if (git(root, "status", "--porcelain").stdout) {
    return { ok: false, error: "refusing: uncommitted changes" };
  }
  if (!git(root, "merge-base", "--is-ancestor", "origin/main", "HEAD").ok) {
    return {
      ok: false,
      error: `refusing: ${branch} is behind origin/main. Run: pnpm factory sync`,
    };
  }
  const count = Number(
    git(root, "rev-list", "--count", "origin/main..HEAD").stdout,
  );
  if (count === 0) {
    out(`nothing to ship: ${branch} has no commits beyond origin/main`);
    return { ok: true, data: { branch, shipped: false } };
  }
  const existing = sh(
    "gh",
    [
      "pr",
      "list",
      "--head",
      branch,
      "--state",
      "open",
      "--json",
      "url",
      "--jq",
      ".[0].url // empty",
    ],
    { cwd: root },
  ).stdout;
  const head = git(root, "rev-parse", "--short", "HEAD").stdout;
  const action = existing
    ? `update the pull request ${existing}`
    : "open a pull request into main";
  out(
    `would push ${count} commit(s) from ${branch} (${head}) to origin/${branch} and ${action}`,
  );
  if (args.includes("--dry-run"))
    return { ok: true, data: { branch, dryRun: true } };
  const pushed = git(root, "push", "origin", `HEAD:refs/heads/${branch}`);
  if (!pushed.ok) return { ok: false, error: `push failed: ${pushed.stderr}` };
  let pr = existing;
  if (!pr) {
    const title = git(
      root,
      "log",
      "-1",
      "--format=%s",
      "origin/main..HEAD",
    ).stdout.replace(/^RALPH: /, "");
    const body = sh("node", [prBody, "--build", "origin/main"], {
      cwd: root,
    }).stdout;
    pr = sh(
      "gh",
      [
        "pr",
        "create",
        "--base",
        "main",
        "--head",
        branch,
        "--title",
        title,
        "--body",
        body,
      ],
      { cwd: root },
    ).stdout;
  }
  out(pr);
  if (args.includes("--open-only"))
    return { ok: true, data: { branch, pr, merged: false } };
  return waitAndMerge({ root, pr, out });
}

async function waitAndMerge({ root, pr, out }) {
  const poll = Number(process.env.SHIP_POLL_SECONDS ?? 30);
  const tick = Number(process.env.SHIP_TICK_SECONDS ?? poll);
  const limit = Number(process.env.SHIP_CI_LIMIT_SECONDS ?? 900);
  const notify = (message) => {
    out(`ship result: ${message}`);
    if (process.env.SHIP_NOTIFY_CMD) sh(process.env.SHIP_NOTIFY_CMD, [message]);
    else tsxRun(root, factoryFile(".sandcastle/notify.ts"), [message]);
  };
  let waited = 0;
  for (;;) {
    const checks =
      sh("gh", ["pr", "checks", pr, "--json", "name,bucket"], { cwd: root })
        .stdout || "[]";
    const body = sh(
      "gh",
      ["pr", "view", pr, "--json", "body", "--jq", ".body"],
      { cwd: root },
    ).stdout;
    const title = sh(
      "gh",
      ["pr", "view", pr, "--json", "title", "--jq", ".title"],
      { cwd: root },
    ).stdout;
    const decided = sh("node", [door, "--decide", "origin/main"], {
      cwd: root,
      env: {
        ...process.env,
        PR_BODY: body,
        PR_TITLE: title,
        CHECKS_JSON: checks,
      },
    }).stdout;
    out(decided);
    if (decided.startsWith("merge:")) break;
    if (decided.startsWith("wait:")) {
      if (waited >= limit) {
        notify(
          `timed out: CI is still running after ${limit}s for ${pr}. Nothing merged. Run ship again once CI finishes.`,
        );
        return {
          ok: false,
          error: `timed out waiting for CI on ${pr}`,
          data: { pr, merged: false },
        };
      }
      await sleep(poll);
      waited += tick;
      continue;
    }
    if (decided.startsWith("block:")) {
      notify(`red: ${pr}. ${decided.replace(/^block: /, "")}`);
    } else {
      notify(`held: ${pr}. ${decided.replace(/^hold: /, "")}`);
    }
    return { ok: true, data: { pr, merged: false, decision: decided } };
  }
  sh("gh", ["pr", "merge", pr, "--merge"], { cwd: root });
  out(`merged ${pr}; waiting for the deploy`);
  await sleep(Number(process.env.SHIP_SETTLE_SECONDS ?? 20));
  for (const workflow of ["CI and deploy"]) {
    const run = sh(
      "gh",
      [
        "run",
        "list",
        "--workflow",
        workflow,
        "--branch",
        "main",
        "--limit",
        "1",
        "--json",
        "databaseId",
        "--jq",
        ".[0].databaseId // empty",
      ],
      { cwd: root },
    ).stdout;
    if (!run) continue;
    if (!sh("gh", ["run", "watch", run, "--exit-status"], { cwd: root }).ok) {
      out(
        `production check failed: the ${workflow} run ${run} failed. Stopping.`,
      );
      notify(`red: the ${workflow} run ${run} failed after merging ${pr}`);
      return {
        ok: false,
        error: `production check failed: ${workflow} run ${run}`,
        data: { pr, merged: true },
      };
    }
    out(`${workflow} run ${run} passed`);
  }
  notify(`merged: ${pr}, and the deploy passed`);
  return { ok: true, data: { pr, merged: true } };
}
