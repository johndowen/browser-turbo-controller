import { spawnSync } from "node:child_process";

export interface BranchPullRequest {
  number: number;
  state: "OPEN" | "MERGED" | "CLOSED";
}

function isBranchPullRequest(value: unknown): value is BranchPullRequest {
  if (typeof value !== "object" || value === null) return false;
  if (!("number" in value) || !("state" in value)) return false;
  return (
    typeof value.number === "number" &&
    (value.state === "OPEN" ||
      value.state === "MERGED" ||
      value.state === "CLOSED")
  );
}

export function pickPullRequest(json: string): BranchPullRequest | null {
  let list: unknown;
  try {
    list = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(list)) return null;
  const prs = list.filter(isBranchPullRequest);
  return (
    prs.find((p) => p.state === "OPEN") ??
    prs.find((p) => p.state === "MERGED") ??
    null
  );
}

export function mergedProblem(
  branch: string,
  pr: BranchPullRequest | null | undefined,
): string | null {
  if (pr?.state !== "MERGED") return null;
  return `The pull request of ${branch} (#${pr.number}) has already merged, so new work here would never ship. Start a fresh branch: scripts/new-worktree.sh feature/<name>.`;
}

export function openNotice(
  pr: BranchPullRequest | null | undefined,
): string | null {
  if (pr?.state !== "OPEN") return null;
  return `This branch has an open pull request: new tickets will join pull request #${pr.number}.`;
}

export function statusLine(pr: BranchPullRequest | null | undefined): string {
  if (!pr) return "pull request: none";
  if (pr.state === "OPEN")
    return `pull request: #${pr.number} open (new tickets will join it)`;
  if (pr.state === "MERGED")
    return `pull request: #${pr.number} merged (start a fresh branch with scripts/new-worktree.sh feature/<name>)`;
  return `pull request: #${pr.number} closed`;
}

export function lookupPullRequest(
  branch: string,
  token?: string,
): BranchPullRequest | null {
  if (!branch) return null;
  const result = spawnSync(
    "gh",
    [
      "pr",
      "list",
      "--head",
      branch,
      "--state",
      "all",
      "--json",
      "number,state",
    ],
    {
      encoding: "utf8",
      env: { ...process.env, ...(token ? { GH_TOKEN: token } : {}) },
    },
  );
  return result.status === 0 ? pickPullRequest(result.stdout) : null;
}

if (process.argv[1]?.endsWith("branchPullRequest.ts")) {
  const branch = spawnSync("git", ["branch", "--show-current"], {
    encoding: "utf8",
  }).stdout.trim();
  console.log(statusLine(lookupPullRequest(branch)));
}
