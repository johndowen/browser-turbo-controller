// Checks that the loop can run, before it starts. Every failure is one plain
// line saying what to do, instead of a stack trace from deep inside a run.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type TokenState = "missing" | "ok" | "rejected" | "unreachable";

/** What the loop needs to be true, gathered from the machine. */
export interface Facts {
  branch: string;
  dirty: boolean;
  /** Whether the current branch contains origin/main. "unknown" when origin could not be fetched. */
  containsOriginMain: boolean | "unknown";
  githubToken: TokenState;
  claudeAuth: boolean;
  docker: boolean;
  image: boolean;
}

const PROTECTED_BRANCHES = ["main", "release"];

/** One plain line per thing that stops the loop. Empty means it can start. */
export function problemsFor(facts: Facts, image: string): string[] {
  const problems: string[] = [];
  if (PROTECTED_BRANCHES.includes(facts.branch) || facts.branch === "") {
    problems.push(
      `On ${facts.branch || "a detached HEAD"}. The loop merges into the current branch, so create a feature branch first: git switch -c feature/<name>.`,
    );
  }
  if (facts.dirty) {
    problems.push(
      "The working tree has uncommitted changes. Commit or stash them.",
    );
  }
  if (facts.containsOriginMain === false) {
    problems.push(
      "This branch does not contain origin/main, so agents would use old prompts and tests. Run: git merge origin/main.",
    );
  } else if (facts.containsOriginMain === "unknown") {
    problems.push(
      "Could not fetch origin to compare with main. Check the network.",
    );
  }
  if (facts.githubToken === "missing") {
    problems.push("GH_TOKEN is missing from .sandcastle/.env.");
  } else if (facts.githubToken === "rejected") {
    problems.push(
      "GitHub rejected GH_TOKEN in .sandcastle/.env. The loop reads this clone's copy, not another checkout's. Regenerate the token and update this file.",
    );
  } else if (facts.githubToken === "unreachable") {
    problems.push(
      "Could not reach GitHub to check GH_TOKEN. Check the network.",
    );
  }
  if (!facts.claudeAuth) {
    problems.push(
      "No CLAUDE_CODE_OAUTH_TOKEN or ANTHROPIC_API_KEY in .sandcastle/.env.",
    );
  }
  if (!facts.docker) {
    problems.push(
      "Docker is not reachable. Start Docker Desktop and turn on its WSL integration.",
    );
  } else if (!facts.image) {
    problems.push(
      `Image ${image} is missing. Build it from .sandcastle/Dockerfile (sandcastle docker build-image).`,
    );
  }
  return problems;
}

/** Reads KEY=value lines, ignoring comments and blank lines. Quotes are removed. */
export function parseEnv(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const at = line.indexOf("=");
    if (at < 1) continue;
    const value = line.slice(at + 1).trim();
    values[line.slice(0, at).trim()] = value.replace(/^(["'])(.*)\1$/, "$2");
  }
  return values;
}

const run = (command: string, args: string[]) =>
  spawnSync(command, args, { encoding: "utf8" });

async function tokenState(token: string | undefined): Promise<TokenState> {
  if (!token) return "missing";
  try {
    const response = await fetch("https://api.github.com/user", {
      headers: { Authorization: `Bearer ${token}`, "User-Agent": "preflight" },
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok ? "ok" : "rejected";
  } catch {
    return "unreachable";
  }
}

function containsOriginMain(): boolean | "unknown" {
  if (run("git", ["fetch", "--quiet", "origin"]).status !== 0) return "unknown";
  return (
    run("git", ["merge-base", "--is-ancestor", "origin/main", "HEAD"])
      .status === 0
  );
}

/** Gathers the facts from this machine and returns the problems, if any. */
export async function preflight(image: string): Promise<string[]> {
  const envPath = fileURLToPath(new URL(".env", import.meta.url));
  const env = existsSync(envPath)
    ? parseEnv(readFileSync(envPath, "utf8"))
    : {};
  const docker = run("docker", ["info"]).status === 0;
  const facts: Facts = {
    branch: run("git", ["branch", "--show-current"]).stdout.trim(),
    dirty: run("git", ["status", "--porcelain"]).stdout.trim() !== "",
    containsOriginMain: containsOriginMain(),
    githubToken: await tokenState(env.GH_TOKEN),
    claudeAuth: Boolean(env.CLAUDE_CODE_OAUTH_TOKEN || env.ANTHROPIC_API_KEY),
    docker,
    image: docker && run("docker", ["image", "inspect", image]).status === 0,
  };
  return problemsFor(facts, image);
}
