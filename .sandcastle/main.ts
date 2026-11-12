// biome-ignore-all lint/suspicious/noExplicitAny: typing needed by sandcastle tooling API; separate cleanup
// Parallel Planner with Review — four-phase orchestration loop
//
// This template drives a multi-phase workflow:
//   Phase 1 (Plan):             An opus agent analyzes open issues, builds a
//                               dependency graph, and outputs a <plan> JSON
//                               listing unblocked issues with branch names.
//   Phase 2 (Execute + Review): For each issue, a sandbox is created via
//                               createSandbox(). The implementer runs first
//                               (100 iterations). If it produces commits, a
//                               reviewer runs in the same sandbox on the same
//                               branch (1 iteration). All issue pipelines run
//                               concurrently via Promise.allSettled().
//   Phase 3 (Merge):            A single agent merges all completed branches
//                               into the current branch.
//
// The outer loop repeats up to MAX_ITERATIONS times so that newly unblocked
// issues are picked up after each round of merges.
//
// Usage:
//   pnpm run sandcastle

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import * as sandcastle from "@ai-hero/sandcastle";
import { docker } from "@ai-hero/sandcastle/sandboxes/docker";
import { z } from "zod";
import { preflight } from "./preflight.ts";
import { isUsageLimit, stopForUsageLimit } from "./usageLimit.ts";

// Same image name `sandcastle docker build-image` produces for this repo.
const IMAGE = "sandcastle:browser-turbo-controller";

// The planner emits its plan as JSON inside <plan> tags; Output.object extracts
// and validates it against this schema. We use Zod here, but any Standard
// Schema validator works just as well — Valibot, ArkType, etc. See
// https://standardschema.dev.
const planSchema = z.object({
  issues: z.array(
    z.object({ id: z.string(), title: z.string(), branch: z.string() }),
  ),
});

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

// Maximum number of plan→execute→merge cycles before stopping.
// Raise this if your backlog is large; lower it for a quick smoke-test run.
const MAX_ITERATIONS = 15;

// Models. Opus plans (dependency reasoning); Sonnet implements, reviews and
// merges, which is much cheaper against a subscription allowance.
const PLANNER_MODEL = "claude-opus-5-5";
const WORKER_MODEL = "claude-sonnet-5-5";

// Stop starting new work once this many REAL output tokens have been used in
// this run. Override with TOKEN_BUDGET_OUTPUT=<n>. The check runs at the start
// of each round, so a round in flight can still finish past the limit; the
// implementer iteration cap below bounds that overshoot.
const TOKEN_BUDGET_OUTPUT = Number(process.env.TOKEN_BUDGET_OUTPUT ?? 150_000);

// Max iterations for one implementer run (was 100).
const IMPLEMENTER_MAX_ITERATIONS = 40;

// Hooks run inside the sandbox before the agent starts each iteration.
// The install is frozen to the committed lockfile, and hoisted so node_modules
// holds no per-package symlinks (Docker-made symlinks cannot be deleted on a
// Windows host; see .npmrc and docs/adr/0004). Loops are run from WSL2.
const hooks = {
  sandbox: {
    onSandboxReady: [
      { command: "pnpm install --frozen-lockfile", timeoutMs: 300_000 },
    ],
  },
};

// Not copying node_modules from the host: the copy shells out to Unix `cp`,
// which a Windows host lacks, and host binaries are Windows builds anyway. The
// onSandboxReady hook above installs inside the Linux sandbox instead.
const copyToWorktree: string[] = [];

// ---------------------------------------------------------------------------
// Token monitoring
//
// Sandcastle reports a usage snapshot of the LAST assistant message in each
// iteration, not a running total, so these figures undercount. Use them to see
// trends and relative cost per agent and per ticket; use your Claude account
// usage page for the real total.
// ---------------------------------------------------------------------------

const totals = {
  agentRuns: 0,
  iterations: 0,
  input: 0,
  cacheRead: 0,
  cacheWrite: 0,
  output: 0,
};
// Real tokens, summed from the captured session files (every assistant message,
// not just the last one). Falls back to the snapshot when no file is available.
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
      // Streaming writes several lines per message; keep the last one per id.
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
) {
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
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------

// Commits on a branch that the current (base) branch does not have yet.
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
    return 0; // The branch does not exist, so there is nothing to merge.
  }
}

// Stop with one plain line per problem, instead of failing deep inside a run.
const blockers = await preflight(IMAGE);
if (blockers.length > 0) {
  for (const blocker of blockers) console.error(`preflight: ${blocker}`);
  process.exit(1);
}

try {
  for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
    if (overBudget()) break;
    console.log(`\n=== Iteration ${iteration}/${MAX_ITERATIONS} ===\n`);

    // -------------------------------------------------------------------------
    // Phase 1: Plan
    //
    // The planning agent (opus, for deeper reasoning) reads the open issue list,
    // builds a dependency graph, and selects the issues that can be worked in
    // parallel right now (i.e., no blocking dependencies on other open issues).
    //
    // It outputs a <plan> JSON block — Output.object parses and validates it.
    // -------------------------------------------------------------------------
    const plan = await sandcastle.run({
      // No install hook: the planner only reads issues, and a hook would run an
      // install inside the bind-mounted host folder (slow, and it would rewrite
      // the host's Windows node_modules).
      sandbox: docker({ imageName: IMAGE }),
      name: "planner",
      // One iteration is enough: the planner just needs to read and reason,
      // not write code. (Structured output requires maxIterations: 1.)
      maxIterations: 1,
      // Opus for planning: dependency analysis benefits from deeper reasoning.
      agent: sandcastle.claudeCode(PLANNER_MODEL),
      promptFile: "./.sandcastle/plan-prompt.md",
      // Extract and validate the <plan> JSON into a typed object. Throws
      // StructuredOutputError if the tag is missing, the JSON is malformed, or
      // validation fails — which aborts the loop.
      output: sandcastle.Output.object({ tag: "plan", schema: planSchema }),
    });

    logUsage("planner", plan);
    const issues = plan.output.issues;

    if (issues.length === 0) {
      // No unblocked work — either everything is done or everything is blocked.
      console.log("No unblocked issues to work on. Exiting.");
      break;
    }

    console.log(
      `Planning complete. ${issues.length} issue(s) to work in parallel:`,
    );
    for (const issue of issues) {
      console.log(`  ${issue.id}: ${issue.title} → ${issue.branch}`);
    }

    // -------------------------------------------------------------------------
    // Phase 2: Execute + Review
    //
    // For each issue, create a sandbox via createSandbox() so the implementer
    // and reviewer share the same sandbox instance per branch. The implementer
    // runs first; if it produces commits, the reviewer runs in the same sandbox.
    //
    // Promise.allSettled means one failing pipeline doesn't cancel the others.
    // -------------------------------------------------------------------------

    const settled = await Promise.allSettled(
      issues.map(async (issue) => {
        const sandbox = await sandcastle.createSandbox({
          branch: issue.branch,
          sandbox: docker({ imageName: IMAGE }),
          hooks,
          copyToWorktree,
        });

        try {
          // Run the implementer
          const implement = await sandbox.run({
            name: "implementer",
            maxIterations: IMPLEMENTER_MAX_ITERATIONS,
            agent: sandcastle.claudeCode(WORKER_MODEL),
            promptFile: "./.sandcastle/implement-prompt.md",
            promptArgs: {
              TASK_ID: issue.id,
              ISSUE_TITLE: issue.title,
              BRANCH: issue.branch,
            },
          });

          logUsage(`implementer #${issue.id}`, implement);

          // Only review if the implementer produced commits
          if (implement.commits.length > 0) {
            const review = await sandbox.run({
              name: "reviewer",
              maxIterations: 1,
              agent: sandcastle.claudeCode(WORKER_MODEL),
              promptFile: "./.sandcastle/review-prompt.md",
              promptArgs: {
                BRANCH: issue.branch,
              },
            });

            logUsage(`reviewer #${issue.id}`, review);

            // Merge commits from both runs so the merge phase sees all of them.
            // Each sandbox.run() only returns commits from its own run.
            return {
              ...review,
              commits: [...implement.commits, ...review.commits],
            };
          }

          return implement;
        } finally {
          await sandbox.close();
        }
      }),
    );

    // A usage limit ends the whole loop cleanly rather than counting as a failed ticket.
    if (
      settled.some((o) => o.status === "rejected" && isUsageLimit(o.reason))
    ) {
      stopForUsageLimit();
    }

    // Log any agents that threw (network error, sandbox crash, etc.), and
    // only pass branches that actually produced commits to the merge phase.
    // An agent that ran successfully but made no commits has nothing to merge.
    // A branch also counts when it is already ahead of the base branch from an
    // earlier round (the agent found the work done and made no new commits).
    const completedIssues: typeof issues = [];
    for (const [i, issue] of issues.entries()) {
      const outcome = settled[i];
      if (outcome?.status === "rejected") {
        console.error(
          `  ✗ ${issue.id} (${issue.branch}) failed: ${outcome.reason}`,
        );
      } else if (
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
      // All agents ran but none made commits — nothing to merge this cycle.
      console.log("No commits produced. Nothing to merge.");
      continue;
    }

    // -------------------------------------------------------------------------
    // Phase 3: Merge
    //
    // One agent merges all completed branches into the current branch,
    // resolving any conflicts and running tests to confirm everything works.
    //
    // The {{BRANCHES}} and {{ISSUES}} prompt arguments are lists that the agent
    // uses to know which branches to merge and which issues to close.
    // -------------------------------------------------------------------------
    const merge = await sandcastle.run({
      hooks,
      // Work in a temporary worktree (merged back to HEAD afterwards) rather than
      // bind-mounting the host folder, so the install above cannot touch the
      // host's node_modules.
      branchStrategy: { type: "merge-to-head" },
      sandbox: docker({ imageName: IMAGE }),
      name: "merger",
      maxIterations: 1,
      agent: sandcastle.claudeCode(WORKER_MODEL),
      promptFile: "./.sandcastle/merge-prompt.md",
      promptArgs: {
        // A markdown list of branch names, one per line.
        BRANCHES: completedBranches.map((b) => `- ${b}`).join("\n"),
        // A markdown list of issue IDs and titles, one per line.
        ISSUES: completedIssues.map((i) => `- ${i.id}: ${i.title}`).join("\n"),
      },
    });

    logUsage("merger", merge);
    console.log("\nBranches merged.");
  }
} catch (error) {
  if (isUsageLimit(error)) stopForUsageLimit();
  throw error;
}

console.log(
  `\nAll done. REAL usage: ${totals.agentRuns} agent runs, ${totals.iterations} iterations, uncached in ${real.input}, cache read ${real.cacheRead}, cache write ${real.cacheWrite}, out ${real.output}`,
);
