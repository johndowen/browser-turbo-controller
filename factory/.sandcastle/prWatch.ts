import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { factoryFile } from "../scripts/packageRoot.mjs";

export const CI_LIMIT_SECONDS = 900;
export const RED_ROUNDS_LIMIT = 3;
export const POLL_SECONDS = 30;

export type Stage =
  | "building"
  | "waiting for CI"
  | "fixing red"
  | "merged"
  | "released"
  | "needs the owner";

export type Verdict = {
  kind: "merge" | "wait" | "block" | "hold";
  reason: string;
  error?: string;
};

export type WatchDeps = {
  decide: () => Promise<Verdict>;
  merge: () => Promise<void>;
  releaseResult: () => Promise<{ ok: boolean; detail: string }>;
  fileTicket: (failingCheck: string, error: string) => Promise<void>;
  fixAndShip: (failingCheck: string, error: string) => Promise<void>;
  notifyOwner: (message: string) => Promise<void>;
  setStage: (stage: Stage, detail?: string) => void;
  sleep: (seconds: number) => Promise<void>;
  ciLimitSeconds?: number;
  redRoundsLimit?: number;
  pollSeconds?: number;
};

export type WatchEnding =
  | "released"
  | "red-past-limit"
  | "hung"
  | "one-way"
  | "release-failed";

export async function watchPullRequest(deps: WatchDeps): Promise<WatchEnding> {
  const limit = deps.ciLimitSeconds ?? CI_LIMIT_SECONDS;
  const maxRounds = deps.redRoundsLimit ?? RED_ROUNDS_LIMIT;
  const poll = deps.pollSeconds ?? POLL_SECONDS;
  let redRounds = 0;
  let waited = 0;
  const escalate = async (why: string) => {
    deps.setStage("needs the owner", why);
    await deps.notifyOwner(why);
  };
  deps.setStage("waiting for CI");
  for (;;) {
    const verdict = await deps.decide();
    if (verdict.kind === "wait") {
      if (waited >= limit) {
        const why = `CI hung: still running after ${limit}s. Nothing merged.`;
        await escalate(why);
        return "hung";
      }
      await deps.sleep(poll);
      waited += poll;
      continue;
    }
    if (verdict.kind === "hold") {
      const why = `one-way door, not merged: ${verdict.reason}`;
      await escalate(why);
      return "one-way";
    }
    if (verdict.kind === "block") {
      if (redRounds >= maxRounds) {
        const why = `red CI after ${redRounds} fix round(s), stopping: ${verdict.reason}`;
        await escalate(why);
        return "red-past-limit";
      }
      redRounds += 1;
      deps.setStage("fixing red", verdict.reason);
      const error = verdict.error ?? "";
      await deps.fileTicket(verdict.reason, error);
      await deps.fixAndShip(verdict.reason, error);
      waited = 0;
      deps.setStage("waiting for CI");
      continue;
    }
    break;
  }
  await deps.merge();
  deps.setStage("merged");
  const release = await deps.releaseResult();
  if (!release.ok) {
    const why = `release or deploy failed after merging: ${release.detail}`;
    await escalate(why);
    return "release-failed";
  }
  deps.setStage("released");
  await deps.notifyOwner(`merged and released: ${release.detail}`);
  return "released";
}

export const STAGE_FILE = ".sandcastle/pr-stage.json";

export function writeStage(stage: Stage, detail = "", file = STAGE_FILE) {
  writeFileSync(
    file,
    JSON.stringify({ stage, detail, at: new Date().toISOString() }),
  );
}

export function stageLine(file = STAGE_FILE): string {
  if (!existsSync(file)) return "pull request stage: building";
  try {
    const s = JSON.parse(readFileSync(file, "utf8")) as {
      stage: string;
      detail?: string;
    };
    return `pull request stage: ${s.stage}${s.detail ? ` (${s.detail.slice(0, 160)})` : ""}`;
  } catch {
    return "pull request stage: unknown";
  }
}

function run(cmd: string, args: string[]) {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  return {
    ok: r.status === 0,
    out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim(),
  };
}

export function failingCheckName(checksJson: string): string {
  try {
    const list = JSON.parse(checksJson) as { name: string; bucket: string }[];
    const bad = list.filter((c) => c.bucket === "fail").map((c) => c.name);
    return bad.length ? bad.join(", ") : "unknown check";
  } catch {
    return "unknown check";
  }
}

export function fixTicketBody(
  pr: string,
  failing: string,
  error: string,
): string {
  return `## What to build\n\nThe check ${failing} fails on ${pr}. Make it pass without skipping, deleting or weakening any test.\n\n## Error\n\n\`\`\`\n${error.slice(-4000)}\n\`\`\`\n\n## Acceptance criteria\n\n- [ ] ${failing} passes on the pull request.\n- [ ] No test is skipped, deleted or weakened.\n`;
}

function failedLog(pr: string): string {
  const link = run("gh", [
    "pr",
    "checks",
    pr,
    "--json",
    "bucket,link",
    "--jq",
    '[.[] | select(.bucket=="fail")][0].link // empty',
  ]).out;
  const id = /runs\/(\d+)/.exec(link)?.[1];
  return id ? run("gh", ["run", "view", id, "--log-failed"]).out : "";
}

export async function realDeps(pr: string): Promise<WatchDeps> {
  const { notifyOwner } = await import("./notify.ts");
  let lastChecks = "[]";
  return {
    decide: async () => {
      const checks = run("gh", ["pr", "checks", pr, "--json", "name,bucket"]);
      lastChecks = checks.out.startsWith("[") ? checks.out : "[]";
      const body = run("gh", [
        "pr",
        "view",
        pr,
        "--json",
        "body",
        "--jq",
        ".body",
      ]);
      const door = spawnSync(
        "node",
        [factoryFile("scripts/ci/door.mjs"), "--decide", "origin/main"],
        {
          encoding: "utf8",
          env: { ...process.env, PR_BODY: body.out, CHECKS_JSON: lastChecks },
        },
      );
      const line = (door.stdout ?? "").trim();
      const kind = line.split(":")[0];
      const reason = line.slice(kind.length + 1).trim();
      if (
        kind === "merge" ||
        kind === "wait" ||
        kind === "block" ||
        kind === "hold"
      )
        return {
          kind,
          reason: kind === "block" ? failingCheckName(lastChecks) : reason,
          error: kind === "block" ? failedLog(pr) : undefined,
        };
      return { kind: "hold", reason: line || "no verdict" };
    },
    merge: async () => {
      const r = run("gh", ["pr", "merge", pr, "--merge"]);
      if (!r.ok) throw new Error(r.out);
    },
    releaseResult: async () => {
      await new Promise((r) => setTimeout(r, 20000));
      for (const wf of ["CI and deploy"]) {
        const id = run("gh", [
          "run",
          "list",
          "--workflow",
          wf,
          "--branch",
          "main",
          "--limit",
          "1",
          "--json",
          "databaseId",
          "--jq",
          ".[0].databaseId // empty",
        ]).out;
        if (!id) continue;
        if (!run("gh", ["run", "watch", id, "--exit-status"]).ok)
          return { ok: false, detail: `the ${wf} run ${id} failed` };
      }
      return { ok: true, detail: pr };
    },
    fileTicket: async (failing, error) => {
      const branch = run("git", ["branch", "--show-current"]).out;
      run("gh", [
        "issue",
        "create",
        "--assignee",
        "@me",
        "--label",
        "ready-for-agent",
        "--label",
        `branch:${branch}`,
        "--title",
        `CI is red on ${branch}: ${failing}`.slice(0, 120),
        "--body",
        fixTicketBody(pr, failing, error),
      ]);
    },
    fixAndShip: async () => {
      spawnSync("pnpm", ["run", "sandcastle"], {
        stdio: "inherit",
        env: { ...process.env, FACTORY_WATCH: "off" },
      });
      run("node", [
        factoryFile("scripts/factory/factory.mjs"),
        "ship",
        "--open-only",
      ]);
    },
    notifyOwner: async (m) => {
      await notifyOwner(m);
    },
    setStage: (s, d) => writeStage(s, d),
    sleep: (s) => new Promise((r) => setTimeout(r, s * 1000)),
  };
}

if (process.argv[1]?.endsWith("prWatch.ts")) {
  if (process.argv[2] === "--status") {
    console.log(stageLine());
  } else if (process.argv[2]) {
    const ending = await watchPullRequest(await realDeps(process.argv[2]));
    console.log(`prWatch: ${ending}`);
    process.exit(ending === "released" ? 0 : 1);
  }
}
