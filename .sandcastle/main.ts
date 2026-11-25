// biome-ignore-all lint/suspicious/noExplicitAny: typing needed by sandcastle tooling API; separate cleanup

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import * as sandcastle from "@ai-hero/sandcastle";
import { z } from "zod";
import { readFactoryLog } from "../scripts/factory/factorylog.mjs";
import { createClient } from "../scripts/port/client.mjs";
import {
  costOf,
  iterationsOf,
  type Role,
  readRuns,
  recordRun,
  summaryLines,
  tokensOfIterations,
  totalsFor,
} from "./agentRuns.ts";
import { lookupPullRequest, openNotice } from "./branchPullRequest.ts";
import {
  runBrowserSuite,
  type ShardResult,
  shardCommand,
  shardDirs,
} from "./browserSuite.ts";
import {
  dockerCpuCount,
  resolveLimit,
  runLimited,
  saveLoad,
} from "./concurrency.ts";
import { writeFactoryLog } from "./factoryLog.ts";
import {
  latestLedger,
  latestScreensSeen,
  latestTraceability,
  type RedRun,
} from "./gates.ts";
import { runMergeSurvivingWatchdog, runTicket } from "./loop.ts";
import { notifyOwner } from "./notify.ts";
import { reporterEnv } from "./portEnv.ts";
import { createReporter, defaultReporterDeps } from "./portReporter.ts";
import { preflight } from "./preflight.ts";
import { configuredSandboxKind, newSandbox } from "./sandbox.ts";
import { decideShip } from "./shipDecision.ts";
import { smokeBlockers } from "./smoke.ts";
import {
  isUsageLimit,
  shouldRecordFailure,
  stopForUsageLimit,
} from "./usageLimit.ts";
import {
  createFailureTracker,
  progressTimesFor,
  runRedTest,
  runWatched,
  type StepName,
} from "./watchdog.ts";

const IMAGE = "sandcastle:browser-turbo-controller";

const planSchema = z.object({
  issues: z.array(
    z.object({ id: z.string(), title: z.string(), branch: z.string() }),
  ),
});

const MAX_ITERATIONS = 15;

const PLANNER_MODEL = "claude-opus-5-5";
const WORKER_MODEL = "claude-sonnet-5-5";

const TOKEN_BUDGET_OUTPUT = Number(process.env.TOKEN_BUDGET_OUTPUT ?? 150_000);

const IMPLEMENTER_MAX_ITERATIONS = 40;

const failures = createFailureTracker();

function watched<Result>(
  step: StepName,
  ticket: string,
  start: (
    signal: AbortSignal,
    logging: {
      type: "file";
      path: string;
      onAgentStreamEvent: (event: { type: string }) => void;
    },
  ) => Promise<Result>,
  removeSandbox: () => Promise<void> = async () => {},
): Promise<Result> {
  let since = Date.now();
  return runWatched({
    step,
    ticket,
    removeSandbox,
    write: writeFactoryLog,
    progressTimes: () =>
      progressTimesFor(readFactoryLog(), step, ticket, since),
    run: (signal) => {
      since = Date.now();
      return start(signal, {
        type: "file",
        path: join(tmpdir(), `factory-${ticket}-${step}.log`),
        onAgentStreamEvent: (event) => {
          if (event.type !== "toolCall") return;
          writeFactoryLog({
            type: "progress",
            kind: "command",
            step,
            ticket,
            text: "tool call",
          });
        },
      });
    },
  });
}

const GATE_RETRIES = Number(process.env.FACTORY_GATE_RETRIES ?? 2);

function issueData(issueId: string): { bodies: string[]; body: string } {
  try {
    const out = execFileSync(
      "gh",
      ["issue", "view", issueId, "--json", "body,comments"],
      { encoding: "utf8" },
    );
    const data = JSON.parse(out) as {
      body: string;
      comments: Array<{ body: string }>;
    };
    return { body: data.body, bodies: data.comments.map((c) => c.body) };
  } catch {
    return { body: "", bodies: [] };
  }
}

function redRunsFor(branch: string, ticket: string): RedRun[] {
  const git = (...args: string[]) =>
    execFileSync("git", args, { encoding: "utf8" }).trim();
  const base = git("merge-base", "HEAD", branch);
  const files = git("diff", "--name-only", "--diff-filter=AM", base, branch)
    .split("\n")
    .filter((f) => /\.test\.(ts|tsx|mjs)$/.test(f));
  if (files.length === 0) return [];
  const dir = mkdtempSync(join(tmpdir(), "red-"));
  try {
    git("worktree", "add", "--detach", dir, base);
    execFileSync("pnpm", ["install", "--frozen-lockfile"], {
      cwd: dir,
      stdio: "ignore",
    });
    execFileSync("git", ["checkout", branch, "--", ...files], { cwd: dir });
    return files.map((file) => {
      const runner = file.startsWith("packages/")
        ? ["vitest", "run", file]
        : ["tsx", "--test", file];
      return runRedTest(
        (timeout) =>
          execFileSync("pnpm", ["exec", ...runner], {
            cwd: dir,
            stdio: "ignore",
            timeout,
            killSignal: "SIGKILL",
          }),
        file,
        ticket,
        writeFactoryLog,
      );
    });
  } finally {
    try {
      git("worktree", "remove", "--force", dir);
    } catch {}
  }
}

function issueComments(issueId: string): string[] {
  try {
    const out = execFileSync(
      "gh",
      [
        "issue",
        "view",
        issueId,
        "--json",
        "comments",
        "--jq",
        "[.comments[].body]",
      ],
      { encoding: "utf8" },
    );
    return z.array(z.string()).parse(JSON.parse(out));
  } catch {
    return [];
  }
}

function hooksFor(ticket: string) {
  return {
    sandbox: {
      onSandboxReady: [
        {
          command: `node scripts/factory/install-deps.mjs ${ticket}`,
          timeoutMs: 330_000,
        },
      ],
    },
  };
}

const hooks = hooksFor("fix");

const copyToWorktree: string[] = [];

const totals = {
  agentRuns: 0,
  iterations: 0,
  input: 0,
  cacheRead: 0,
  cacheWrite: 0,
  output: 0,
};
const real = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };

function sessionUsage(path: string | undefined) {
  const byMessage = new Map<
    string,
    { i: number; r: number; w: number; o: number }
  >();
  if (!path) return undefined;
  try {
    for (const line of readFileSync(path, "utf8").split("\n")) {
      if (!line.trim()) continue;
      let entry: any;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      const usage = entry?.message?.usage;
      if (entry?.type !== "assistant" || !usage) continue;
      byMessage.set(entry.message.id ?? entry.uuid, {
        i: usage.input_tokens ?? 0,
        r: usage.cache_read_input_tokens ?? 0,
        w: usage.cache_creation_input_tokens ?? 0,
        o: usage.output_tokens ?? 0,
      });
    }
  } catch {
    return undefined;
  }
  const sum = { i: 0, r: 0, w: 0, o: 0 };
  for (const u of byMessage.values()) {
    sum.i += u.i;
    sum.r += u.r;
    sum.w += u.w;
    sum.o += u.o;
  }
  return sum;
}

async function measured<T>(
  ticket: string | null,
  role: Role,
  attempt: number,
  model: string,
  fn: () => Promise<T>,
): Promise<T> {
  const started = Date.now();
  const save = (source: unknown, outcome: "ok" | "failed") => {
    const tokens = tokensOfIterations(iterationsOf(source));
    recordRun({
      ticket,
      role,
      attempt,
      ...tokens,
      costUsd: costOf(model, tokens),
      durationSeconds: Math.round((Date.now() - started) / 1000),
      outcome,
    });
  };
  try {
    const result = await fn();
    save(result, "ok");
    return result;
  } catch (error) {
    save(error, "failed");
    throw error;
  }
}

function ticketTokens(ticket: string) {
  const t = totalsFor(readRuns(), ticket);
  return {
    inputTokens: t.input,
    outputTokens: t.output,
    cacheReadTokens: t.cacheRead,
    cacheWriteTokens: t.cacheWrite,
    costUsd: t.costUsd,
  };
}

function overBudget(): boolean {
  if (real.output < TOKEN_BUDGET_OUTPUT) return false;
  console.log(
    `\nToken budget reached (${real.output} real output tokens >= ${TOKEN_BUDGET_OUTPUT}). Stopping before starting more work.`,
  );
  return true;
}

function logUsage(
  label: string,
  result: {
    iterations: Array<{
      sessionFilePath?: string;
      usage?: {
        inputTokens: number;
        cacheCreationInputTokens: number;
        cacheReadInputTokens: number;
        outputTokens: number;
      };
    }>;
  },
): number {
  let input = 0,
    cacheRead = 0,
    cacheWrite = 0,
    output = 0;
  for (const it of result.iterations) {
    const full = sessionUsage(it.sessionFilePath);
    if (full) {
      real.input += full.i;
      real.cacheRead += full.r;
      real.cacheWrite += full.w;
      real.output += full.o;
    } else {
      real.input += it.usage?.inputTokens ?? 0;
      real.cacheRead += it.usage?.cacheReadInputTokens ?? 0;
      real.cacheWrite += it.usage?.cacheCreationInputTokens ?? 0;
      real.output += it.usage?.outputTokens ?? 0;
    }
    input += it.usage?.inputTokens ?? 0;
    cacheRead += it.usage?.cacheReadInputTokens ?? 0;
    cacheWrite += it.usage?.cacheCreationInputTokens ?? 0;
    output += it.usage?.outputTokens ?? 0;
  }
  totals.agentRuns++;
  totals.iterations += result.iterations.length;
  totals.input += input;
  totals.cacheRead += cacheRead;
  totals.cacheWrite += cacheWrite;
  totals.output += output;
  console.log(
    `  [usage] ${label}: ${result.iterations.length} iteration(s), in ${input}, cache read ${cacheRead}, cache write ${cacheWrite}, out ${output}  | running: ${totals.agentRuns} runs, ${totals.iterations} iterations | REAL so far: out ${real.output}, cache read ${real.cacheRead}, cache write ${real.cacheWrite} (budget ${TOKEN_BUDGET_OUTPUT} out)`,
  );
  return output;
}

function commitsAhead(branch: string): number {
  try {
    const base = execFileSync("git", ["branch", "--show-current"], {
      encoding: "utf8",
    }).trim();
    const count = execFileSync(
      "git",
      ["rev-list", "--count", `${base}..${branch}`],
      { encoding: "utf8" },
    );
    return Number(count.trim());
  } catch {
    return 0;
  }
}

let loopFailed = false;
let drained = false;

function git(...args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function isAncestorOfHead(ref: string): boolean {
  try {
    git("merge-base", "--is-ancestor", ref, "HEAD");
    return true;
  } catch {
    return false;
  }
}

function shipFacts() {
  let behindMain = true;
  let commitsAheadOfMain = 0;
  try {
    git("fetch", "-q", "origin");
    behindMain = !isAncestorOfHead("origin/main");
    commitsAheadOfMain = Number(
      git("rev-list", "--count", "origin/main..HEAD"),
    );
  } catch {
    behindMain = true;
  }
  return {
    setting: process.env.FACTORY_SHIP,
    branch: git("branch", "--show-current"),
    loopFailed: loopFailed || failures.runFailed || !drained,
    behindMain,
    commitsAhead: commitsAheadOfMain,
  };
}

function runShard(shard: number, total: number): Promise<ShardResult> {
  return new Promise((resolve) => {
    const lines: string[] = [];
    const port = 4200 + shard;
    const { command, args } = shardCommand(
      chosen.kind,
      IMAGE,
      process.cwd(),
      shard,
      total,
      port,
    );
    const dirs = shardDirs(shard);
    const child = spawn(command, args, {
      env: {
        ...process.env,
        E2E_REUSE_BUILD: "1",
        E2E_PORT: String(port),
        PLAYWRIGHT_HTML_OUTPUT_DIR: dirs.report,
        E2E_OUTPUT_DIR: dirs.results,
      },
    });
    const keep = (chunk: Buffer) => {
      lines.push(...chunk.toString().split("\n"));
      if (lines.length > 80) lines.splice(0, lines.length - 80);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    child.on("error", (e) => resolve({ shard, ok: false, tail: String(e) }));
    child.on("close", (code) =>
      resolve({ shard, ok: code === 0, tail: lines.join("\n") }),
    );
  });
}

async function runShards(total: number): Promise<ShardResult[]> {
  execFileSync("pnpm", ["build"], {
    stdio: "inherit",
    env: {
      ...process.env,
      VITE_SPOTIFY_CLIENT_ID: "e2e-client",
      VITE_CLERK_PUBLISHABLE_KEY: "pk_test_e2e",
    },
  });
  return Promise.all(
    Array.from({ length: total }, (_, i) => runShard(i + 1, total)),
  );
}

async function finalBrowserSuite() {
  if (loopFailed || failures.runFailed || !drained) return;
  const result = await runBrowserSuite({
    retries: GATE_RETRIES,
    log: console.log,
    runShards,
    runFixer: async (failures) => {
      await measured(null, "fixer", 1, WORKER_MODEL, async () =>
        sandcastle.run({
          hooks,
          branchStrategy: { type: "merge-to-head" },
          sandbox: await provider(),
          name: "implementer",
          maxIterations: 1,
          agent: sandcastle.claudeCode(WORKER_MODEL),
          promptFile: "./.sandcastle/browser-fix-prompt.md",
          promptArgs: { FAILURES: failures },
        }),
      );
    },
  });
  if (!result.pass) loopFailed = true;
}

function shipIfFinished() {
  const decision = decideShip(shipFacts());
  console.log(`\nShip: ${decision.reason}`);
  if (!decision.ship) return;
  try {
    const out = execFileSync(
      "node",
      ["scripts/factory/factory.mjs", "ship", "--open-only"],
      {
        encoding: "utf8",
      },
    );
    console.log(out.trim());
    const pr = out.trim().split("\n").pop() ?? "";
    if (/^https?:/.test(pr) && process.env.FACTORY_WATCH !== "off") {
      const watched = spawnSync(
        "pnpm",
        ["exec", "tsx", ".sandcastle/prWatch.ts", pr],
        {
          stdio: "inherit",
        },
      );
      console.log(
        `Ship: pull request watch ended with status ${watched.status}`,
      );
    }
  } catch (error) {
    console.log(`Ship: failed, nothing more is pushed. ${error}`);
  }
}

const blockers = [...(await preflight(IMAGE)), ...(await smokeBlockers())];
const chosen = configuredSandboxKind();
if (blockers.length > 0 || "error" in chosen) {
  for (const blocker of blockers) console.error(`preflight: ${blocker}`);
  notifyOwner(
    `The factory cannot start: ${blockers[0] ?? "invalid sandbox setting"}. Fix it, then run pnpm factory launch.`,
  );
  process.exit(1);
}
const joinNotice = openNotice(
  lookupPullRequest(
    execFileSync("git", ["branch", "--show-current"], {
      encoding: "utf8",
    }).trim(),
  ),
);
if (joinNotice) console.log(`preflight: ${joinNotice}`);
const provider = () => newSandbox(chosen.kind, IMAGE);
const portCredentials = reporterEnv(process.env);
const portReporter = createReporter(
  {
    factoryId: `${hostname()}-${process.pid}`,
    branch: git("branch", "--show-current"),
    tickets: [],
  },
  defaultReporterDeps(
    portCredentials,
    () => createClient(portCredentials).call,
  ),
);
portReporter.start();
process.on("exit", () => portReporter.stop());
console.log(`Sandbox: ${chosen.kind}`);
const sandboxLimit = resolveLimit(
  process.env.FACTORY_MAX_SANDBOXES,
  dockerCpuCount(),
);
console.log(`Sandboxes at once: ${sandboxLimit}`);

try {
  for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
    if (overBudget()) {
      loopFailed = true;
      break;
    }
    console.log(`\n=== Iteration ${iteration}/${MAX_ITERATIONS} ===\n`);

    const plan = await measured(null, "planner", iteration, PLANNER_MODEL, () =>
      watched("planner", "-", async (signal, logging) =>
        sandcastle.run({
          signal,
          logging,
          sandbox: await provider(),
          name: "planner",
          maxIterations: 1,
          agent: sandcastle.claudeCode(PLANNER_MODEL),
          promptFile: "./.sandcastle/plan-prompt.md",
          output: sandcastle.Output.object({ tag: "plan", schema: planSchema }),
        }),
      ),
    );

    logUsage("planner", plan);
    const issues = plan.output.issues;

    if (issues.length === 0) {
      console.log("No unblocked issues to work on. Exiting.");
      drained = true;
      break;
    }

    console.log(
      `Planning complete. ${issues.length} issue(s) to work in parallel:`,
    );
    for (const issue of issues) {
      console.log(`  ${issue.id}: ${issue.title} → ${issue.branch}`);
    }

    const settled = await runLimited(
      issues,
      sandboxLimit,
      async (issue) => {
        const sandbox = await sandcastle.createSandbox({
          branch: issue.branch,
          sandbox: await provider(),
          hooks: hooksFor(issue.id),
          copyToWorktree,
        });

        const startedAt = new Date();
        const stats = {
          attempts: 0,
          gateRetries: 0,
          failedGates: new Set<string>(),
          agentRuns: 0,
          stage: "implementer",
        };
        const endTicket = (status: "merged" | "failed") =>
          portReporter.ticketEnded({
            ticketNumber: Number(issue.id),
            title: issue.title,
            branch: issue.branch,
            status,
            stage: stats.stage,
            attempts: stats.attempts,
            gateRetries: stats.gateRetries,
            failedGates: [...stats.failedGates],
            agentRuns: stats.agentRuns,
            ...ticketTokens(issue.id),
            minutes: Math.round((Date.now() - startedAt.getTime()) / 600) / 100,
            started: startedAt,
            finished: new Date(),
          });
        portReporter.progress("implementer", Number(issue.id));
        try {
          const done = await runTicket(
            {
              retries: GATE_RETRIES,
              onVerdicts: (verdicts) => {
                stats.attempts++;
                const failed = verdicts.filter((v) => !v.pass);
                if (failed.length > 0) stats.gateRetries++;
                for (const v of failed) stats.failedGates.add(v.gate);
              },
              commitsAhead: (i) => commitsAhead(i.branch),
              log: console.log,
              runStage: async (call) => {
                const result = await measured(
                  issue.id,
                  call.name,
                  Math.max(stats.attempts, 0) + 1,
                  WORKER_MODEL,
                  () =>
                    watched(call.name, issue.id, (signal, logging) =>
                      sandbox.run({
                        name: call.name,
                        signal,
                        logging,
                        maxIterations:
                          call.name === "implementer"
                            ? IMPLEMENTER_MAX_ITERATIONS
                            : 1,
                        agent: sandcastle.claudeCode(WORKER_MODEL),
                        promptFile: call.promptFile,
                        promptArgs: call.promptArgs,
                      }),
                    ),
                );
                stats.stage = call.name;
                stats.agentRuns++;
                logUsage(`${call.name} #${issue.id}`, result);
                portReporter.progress(call.name, Number(issue.id));
                return result;
              },
              gateInput: () => {
                const comments = issueComments(issue.id);
                const ticket = issueData(issue.id);
                return {
                  issueId: issue.id,
                  reviewComment: latestScreensSeen(comments),
                  ledgerComment: latestLedger(comments),
                  ticketBody: ticket.body,
                  traceComment: latestTraceability(ticket.bodies),
                  redRuns: redRunsFor(issue.branch, issue.id),
                };
              },
            },
            issue,
          );
          endTicket("merged");
          return done;
        } catch (error) {
          if (shouldRecordFailure(error)) endTicket("failed");
          throw error;
        } finally {
          await sandbox.close();
        }
      },
      saveLoad,
    );

    if (
      settled.some((o) => o.status === "rejected" && isUsageLimit(o.reason))
    ) {
      stopForUsageLimit();
    }

    const completedIssues: typeof issues = [];
    for (const [i, issue] of issues.entries()) {
      const outcome = settled[i];
      if (outcome?.status === "rejected") {
        failures.fail(issue.id);
        console.error(
          `  ✗ ${issue.id} (${issue.branch}) failed: ${outcome.reason}`,
        );
      } else if (outcome?.status === "fulfilled") {
        failures.pass(issue.id);
      }
      if (
        outcome?.status === "fulfilled" &&
        (outcome.value.commits.length > 0 || commitsAhead(issue.branch) > 0)
      ) {
        completedIssues.push(issue);
      }
    }

    const completedBranches = completedIssues.map((i) => i.branch);

    console.log(
      `\nExecution complete. ${completedBranches.length} branch(es) with commits:`,
    );
    for (const branch of completedBranches) {
      console.log(`  ${branch}`);
    }

    if (completedBranches.length === 0) {
      console.log("No commits produced. Nothing to merge.");
      continue;
    }

    const merge = await runMergeSurvivingWatchdog(
      {
        runStage: async (call) =>
          measured(null, "merger", 1, WORKER_MODEL, () =>
            watched("merger", "-", async (signal, logging) =>
              sandcastle.run({
                signal,
                logging,
                hooks,
                branchStrategy: { type: "merge-to-head" },
                sandbox: await provider(),
                name: call.name,
                maxIterations: 1,
                agent: sandcastle.claudeCode(WORKER_MODEL),
                promptFile: call.promptFile,
                promptArgs: call.promptArgs,
              }),
            ),
          ),
      },
      completedIssues,
    );

    if (merge) {
      logUsage("merger", merge);
      console.log("\nBranches merged.");
    } else {
      loopFailed = true;
    }
  }
} catch (error) {
  if (isUsageLimit(error)) stopForUsageLimit();
  throw error;
}

await finalBrowserSuite();

shipIfFinished();

console.log(
  `\nAll done. REAL usage: ${totals.agentRuns} agent runs, ${totals.iterations} iterations, uncached in ${real.input}, cache read ${real.cacheRead}, cache write ${real.cacheWrite}, out ${real.output}`,
);

for (const l of summaryLines(readRuns())) console.log(l);
