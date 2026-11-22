import { readFileSync } from "node:fs";
import {
  failureNotes,
  formatVerdict,
  type GateInput,
  runGates,
  type Verdict,
} from "./gates.ts";
import { isIdleTimeout } from "./idleLimit.ts";

export type Issue = { id: string; title: string; branch: string };

export type StageCall = {
  name: "planner" | "implementer" | "reviewer" | "merger";
  promptFile: string;
  promptArgs?: Record<string, string>;
};

export type StageResult = { commits: unknown[] };

export type LoopDeps = {
  runStage: (call: StageCall) => Promise<StageResult>;
  gateInput: (issue: Issue) => GateInput;
  retries: number;
  commitsAhead?: (issue: Issue) => number;
  log?: (line: string) => void;
};

const BUILT_IN = new Set(["SOURCE_BRANCH", "TARGET_BRANCH"]);

export function checkPrompt(
  promptFile: string,
  promptArgs: Record<string, string> = {},
  read: (file: string) => string = (f) => readFileSync(f, "utf8"),
): void {
  for (const [key, value] of Object.entries(promptArgs)) {
    if (String(value).trim() === "") {
      throw new Error(`prompt ${promptFile}: argument ${key} is empty`);
    }
  }
  const text = read(promptFile);
  const used = new Set(
    [...text.matchAll(/\{\{([A-Z_]+)\}\}/g)].map((m) => m[1] as string),
  );
  for (const key of used) {
    if (!(key in promptArgs) && !BUILT_IN.has(key)) {
      throw new Error(`prompt ${promptFile}: argument ${key} is not passed`);
    }
  }
}

export async function runTicket(
  deps: LoopDeps,
  issue: Issue,
): Promise<{ commits: unknown[]; verdicts: Verdict[] }> {
  let notes = "This is the first attempt.";
  let commits: unknown[] = [];
  let verdicts: Verdict[] = [];
  for (let attempt = 0; attempt <= deps.retries; attempt++) {
    const implement = await deps.runStage({
      name: "implementer",
      promptFile: "./.sandcastle/implement-prompt.md",
      promptArgs: {
        TASK_ID: issue.id,
        ISSUE_TITLE: issue.title,
        BRANCH: issue.branch,
        RETRY_NOTES: notes,
      },
    });
    commits = [...commits, ...implement.commits];
    if (
      implement.commits.length === 0 &&
      attempt === 0 &&
      (deps.commitsAhead?.(issue) ?? 0) === 0
    ) {
      return { commits, verdicts };
    }

    const review = await deps.runStage({
      name: "reviewer",
      promptFile: "./.sandcastle/review-prompt.md",
      promptArgs: { BRANCH: issue.branch },
    });
    commits = [...commits, ...review.commits];

    verdicts = runGates(deps.gateInput(issue));
    for (const verdict of verdicts) {
      deps.log?.(formatVerdict(issue.id, verdict));
    }
    if (verdicts.every((v) => v.pass)) return { commits, verdicts };
    if (attempt === deps.retries) {
      throw new Error(
        `verdict #${issue.id} FAILED after ${deps.retries} retries: ${failureNotes(verdicts)}`,
      );
    }
    notes = `A previous attempt failed its stage gate. Fix this, then finish again:\n${failureNotes(verdicts)}`;
  }
  return { commits, verdicts };
}

export async function runMerge<Result extends StageResult>(
  deps: { runStage: (call: StageCall) => Promise<Result> },
  issues: Issue[],
): Promise<Result> {
  return deps.runStage({
    name: "merger",
    promptFile: "./.sandcastle/merge-prompt.md",
    promptArgs: {
      BRANCHES: issues.map((i) => `- ${i.branch}`).join("\n"),
      ISSUES: issues.map((i) => `- ${i.id}: ${i.title}`).join("\n"),
    },
  });
}

export async function runMergeSurvivingIdle<Result extends StageResult>(
  deps: { runStage: (call: StageCall) => Promise<Result> },
  issues: Issue[],
  log: (line: string) => void = console.log,
): Promise<Result | undefined> {
  try {
    return await runMerge(deps, issues);
  } catch (error) {
    if (!isIdleTimeout(error)) throw error;
    log(
      `merger stopped for being idle; the loop goes on to the next round: ${error instanceof Error ? error.message : String(error)}`,
    );
    return undefined;
  }
}
