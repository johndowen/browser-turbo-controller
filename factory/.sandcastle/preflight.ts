import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import {
  mainCheckout,
  settingsPath,
} from "../scripts/factory/link-settings.mjs";
import { factoryRel } from "../scripts/packageRoot.mjs";
import {
  type BranchPullRequest,
  lookupPullRequest,
  mergedProblem,
} from "./branchPullRequest.ts";
import { pinsFactoryPackage, readTokenProblem } from "./factoryPackage.ts";
import { groupingProblems } from "./grouping.ts";
import { configuredFilter, filterProblem, laneProblem } from "./readyFilter.ts";
import {
  configuredSandboxKind,
  nativeTmpProblem,
  playwrightBrowsersPath,
  type SandboxKind,
  sandboxFor,
} from "./sandbox.ts";

export type TokenState =
  | "missing"
  | "ok"
  | "rejected"
  | "no-repo-access"
  | "unreachable";

export interface Facts {
  branch: string;
  dirty: boolean;
  containsOriginMain: boolean | "unknown";
  githubToken: TokenState;
  repo?: string;
  claudeAuth: boolean;
  sandbox: SandboxKind | { error: string };
  docker?: boolean;
  image?: boolean;
  imageHasGitleaks?: boolean;
  nativeSandbox?: string | null;
  tmpProblem?: string | null;
  missingTools?: string[];
  pnpm?: { found: string; pinned: string } | null;
  playwrightBrowsers?: string | null;
  filterProblem?: string | null;
  laneProblem?: string | null;
  groupingProblems?: string[];
  pullRequest?: BranchPullRequest | null;
  mainEnvPath?: string;
  readTokenProblem?: string | null;
}

export function linkAdvice(mainEnvPath: string | undefined): string {
  return mainEnvPath
    ? ` The main checkout's copy at ${mainEnvPath} has it. Link it: ln -sf ${mainEnvPath} .sandcastle/.env`
    : "";
}

const PROTECTED_BRANCHES = ["main"];

export const HOST_TOOLS = [
  "git",
  "node",
  "pnpm",
  "claude",
  "gh",
  "jq",
  "gitleaks",
];

function sandboxProblems(facts: Facts, image: string): string[] {
  const { sandbox } = facts;
  if (typeof sandbox !== "string") return [sandbox.error];
  if (sandbox === "docker") {
    if (!facts.docker)
      return [
        "Docker is not reachable. Start Docker Desktop (on Windows, with its WSL integration on).",
      ];
    if (facts.image && facts.imageHasGitleaks === false)
      return [
        `Image ${image} has no gitleaks, which the secret scan (a check CI gates on) needs. Rebuild it from the layers under ${factoryRel(".sandcastle/image")} (node ${factoryRel(".sandcastle/image/compose.mjs")} > Dockerfile) (pnpm exec sandcastle docker build-image --image-name ${image}).`,
      ];
    return facts.image
      ? []
      : [
          `Image ${image} is missing. Build it from the layers under ${factoryRel(".sandcastle/image")} (node ${factoryRel(".sandcastle/image/compose.mjs")} > Dockerfile) (pnpm exec sandcastle docker build-image --image-name ${image}).`,
        ];
  }
  const problems: string[] = [];
  if (facts.nativeSandbox) problems.push(facts.nativeSandbox);
  if (facts.tmpProblem) problems.push(facts.tmpProblem);
  if (facts.missingTools && facts.missingTools.length > 0) {
    problems.push(
      `The ${sandbox} sandbox runs your own tools, and these are not on PATH: ${facts.missingTools.join(", ")}. Install them on this machine.`,
    );
  }
  if (facts.pnpm) {
    problems.push(
      `The pnpm on PATH is ${facts.pnpm.found}, but this repo pins ${facts.pnpm.pinned}, and pnpm cannot switch versions inside the ${sandbox} sandbox. With Node 22 active, run: corepack enable pnpm.`,
    );
  }
  if (facts.playwrightBrowsers) {
    problems.push(
      `Playwright's Chromium is not installed at ${facts.playwrightBrowsers}, so agents cannot run browser tests. Run: pnpm exec playwright install chromium.`,
    );
  }
  return problems;
}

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
    problems.push(
      `GH_TOKEN is missing from .sandcastle/.env.${linkAdvice(facts.mainEnvPath)}`,
    );
  } else if (facts.githubToken === "rejected") {
    problems.push(
      "GitHub rejected GH_TOKEN in .sandcastle/.env. The loop reads this clone's copy, not another checkout's. Regenerate the token and update this file.",
    );
  } else if (facts.githubToken === "no-repo-access") {
    problems.push(
      `GH_TOKEN in .sandcastle/.env is valid but cannot read the issues of ${facts.repo ?? "this repo"}. A collaborator on a repo in someone else's personal account needs a classic token with the repo scope (see ${factoryRel(".sandcastle/.env.example")}).`,
    );
  } else if (facts.githubToken === "unreachable") {
    problems.push(
      "Could not reach GitHub to check GH_TOKEN. Check the network.",
    );
  }
  if (!facts.claudeAuth) {
    problems.push(
      `No CLAUDE_CODE_OAUTH_TOKEN or ANTHROPIC_API_KEY in .sandcastle/.env.${linkAdvice(facts.mainEnvPath)}`,
    );
  }
  problems.push(...sandboxProblems(facts, image));
  if (facts.filterProblem) problems.push(facts.filterProblem);
  if (facts.laneProblem) problems.push(facts.laneProblem);
  problems.push(...(facts.groupingProblems ?? []));
  if (facts.readTokenProblem) problems.push(facts.readTokenProblem);
  const merged = mergedProblem(facts.branch, facts.pullRequest);
  if (merged) problems.push(merged);
  return problems;
}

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

export function repoSlug(remoteUrl: string): string | undefined {
  const match = remoteUrl
    .trim()
    .match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/);
  return match ? `${match[1]}/${match[2]}` : undefined;
}

const run = (command: string, args: string[]) =>
  spawnSync(command, args, { encoding: "utf8" });

async function tokenState(
  token: string | undefined,
  repo: string | undefined,
): Promise<TokenState> {
  if (!token) return "missing";
  const get = (path: string) =>
    fetch(`https://api.github.com${path}`, {
      headers: { Authorization: `Bearer ${token}`, "User-Agent": "preflight" },
      signal: AbortSignal.timeout(10_000),
    });
  try {
    if (!(await get("/user")).ok) return "rejected";
    if (!repo) return "ok";
    return (await get(`/repos/${repo}/issues?per_page=1`)).ok
      ? "ok"
      : "no-repo-access";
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

function nativeSandboxProblem(kind: SandboxKind, image: string): string | null {
  try {
    sandboxFor(kind, image);
    return null;
  } catch (error) {
    const { message, fixCommand } = error as {
      message?: string;
      fixCommand?: string;
    };
    return `The ${kind} sandbox cannot start: ${message ?? String(error)}${fixCommand ? ` Fix: ${fixCommand}` : ""}`;
  }
}

const onPath = (tool: string) =>
  run("sh", ["-c", `command -v ${tool}`]).status === 0;

export function pinnedPnpm(packageJson: string): string | undefined {
  const field = (JSON.parse(packageJson) as { packageManager?: string })
    .packageManager;
  return field?.match(/^pnpm@([^+]+)/)?.[1];
}

function pnpmMismatch(): Facts["pnpm"] {
  const pinned = pinnedPnpm(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
  );
  if (!pinned) return null;
  const found = spawnSync("pnpm", ["--version"], {
    encoding: "utf8",
    env: {
      ...process.env,
      npm_config_manage_package_manager_versions: "false",
    },
  }).stdout.trim();
  return !found || found === pinned ? null : { found, pinned };
}

function sandboxFacts(
  sandbox: Facts["sandbox"],
  image: string,
): Partial<Facts> {
  if (typeof sandbox !== "string") return {};
  if (sandbox === "docker") {
    const docker = run("docker", ["info"]).status === 0;
    const hasImage =
      docker && run("docker", ["image", "inspect", image]).status === 0;
    return {
      docker,
      image: hasImage,
      imageHasGitleaks:
        hasImage &&
        run("docker", [
          "run",
          "--rm",
          "--entrypoint",
          "gitleaks",
          image,
          "version",
        ]).status === 0,
    };
  }
  const browsers = playwrightBrowsersPath(
    process.platform,
    process.env,
    homedir(),
  );
  return {
    nativeSandbox: nativeSandboxProblem(sandbox, image),
    tmpProblem: nativeTmpProblem(sandbox),
    missingTools: HOST_TOOLS.filter((tool) => !onPath(tool)),
    pnpm: pnpmMismatch(),
    playwrightBrowsers: existsSync(browsers) ? null : browsers,
  };
}

function groupedTicketProblems(
  branch: string,
  env: Record<string, string>,
): string[] {
  const token = env.GH_TOKEN ? { GH_TOKEN: env.GH_TOKEN } : {};
  const gh = (args: string[]) =>
    spawnSync("gh", args, {
      encoding: "utf8",
      env: { ...process.env, ...token },
    });
  const me = gh(["api", "user", "--jq", ".login"]);
  const list = gh([
    "issue",
    "list",
    "--label",
    "ready-for-agent",
    "--state",
    "open",
    "--limit",
    "200",
    "--json",
    "number,title,assignees,labels",
  ]);
  if (me.status !== 0 || list.status !== 0) return [];
  const raw = JSON.parse(list.stdout) as {
    number: number;
    title: string;
    assignees: { login: string }[];
    labels: { name: string }[];
  }[];
  return groupingProblems(
    branch,
    raw.map((r) => ({
      number: r.number,
      title: r.title,
      assignees: r.assignees.map((a) => a.login),
      labels: r.labels.map((l) => l.name),
      openBlockers: 0,
    })),
    me.stdout.trim(),
  );
}

const ENV_PATH = settingsPath(".sandcastle/.env");

function mainEnvWithWhatIsMissing(
  env: Record<string, string>,
): string | undefined {
  const main = mainCheckout(process.cwd());
  if (!main) return undefined;
  const path = join(main, ".sandcastle", ".env");
  if (resolve(path) === resolve(ENV_PATH) || !existsSync(path))
    return undefined;
  const theirs = parseEnv(readFileSync(path, "utf8"));
  const gives =
    (!env.GH_TOKEN && theirs.GH_TOKEN) ||
    (!(env.CLAUDE_CODE_OAUTH_TOKEN || env.ANTHROPIC_API_KEY) &&
      (theirs.CLAUDE_CODE_OAUTH_TOKEN || theirs.ANTHROPIC_API_KEY));
  return gives ? path : undefined;
}

export async function preflight(image: string): Promise<string[]> {
  const env = existsSync(ENV_PATH)
    ? parseEnv(readFileSync(ENV_PATH, "utf8"))
    : {};
  const chosen = configuredSandboxKind();
  const sandbox = "error" in chosen ? chosen : chosen.kind;
  const repo = repoSlug(run("git", ["remote", "get-url", "origin"]).stdout);
  const branch = run("git", ["branch", "--show-current"]).stdout.trim();
  const facts: Facts = {
    branch,
    dirty: run("git", ["status", "--porcelain"]).stdout.trim() !== "",
    containsOriginMain: containsOriginMain(),
    githubToken: await tokenState(env.GH_TOKEN, repo),
    repo,
    claudeAuth: Boolean(env.CLAUDE_CODE_OAUTH_TOKEN || env.ANTHROPIC_API_KEY),
    sandbox,
    filterProblem: filterProblem(configuredFilter()),
    laneProblem: laneProblem(branch, configuredFilter()),
    groupingProblems: groupedTicketProblems(branch, env),
    pullRequest: lookupPullRequest(branch, env.GH_TOKEN),
    mainEnvPath: mainEnvWithWhatIsMissing(env),
    readTokenProblem: readTokenProblem(
      pinsFactoryPackage(
        readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
        readPackageConfig(),
      ),
      env.FACTORY_READ_TOKEN,
      packageName(readPackageConfig() ?? { scope: "", registry: "" }),
    ),
    ...sandboxFacts(sandbox, image),
  };
  return problemsFor(facts, image);
}
