import { readFileSync } from "node:fs";
import { type LogEntry, writeFactoryLog } from "./factoryLog.ts";
import {
  failureNotes,
  formatVerdict,
  type Gate,
  type GateInput,
  runGates,
  type Verdict,
} from "./gates.ts";
import { promptPath } from "./promptSlots.ts";
import { isWatchdogFailure } from "./watchdog.ts";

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
  gates?: Gate[];
  retries: number;
  commitsAhead?: (issue: Issue) => number;
  log?: (line: string) => void;
  factoryLog?: (entry: LogEntry) => void;
  onVerdicts?: (verdicts: Verdict[]) => void;
};

function commitLabel(commit: unknown): string {
  if (typeof commit === "object" && commit !== null && "sha" in commit) {
    return String(commit.sha);
  }
  return "commit";
}

export function loggedStage<
  Deps extends Pick<LoopDeps, "runStage" | "factoryLog">,
>(deps: Deps, ticket: string): (call: StageCall) => Promise<StageResult> {
  const write = deps.factoryLog ?? writeFactoryLog;
  return async (call) => {
    const progress = (kind: LogEntry["kind"], text: string) =>
      write({ type: "progress", kind, step: call.name, ticket, text });
    write({ type: "start", step: call.name, ticket, text: "launching" });
    try {
      const result = await deps.runStage(call);
      progress("command", `${call.name} returned`);
      for (const commit of result.commits) {
        progress("commit", commitLabel(commit));
      }
      progress("end", `outcome ok, ${result.commits.length} commits`);
      return result;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      progress("end", `outcome failed: ${reason}`);
      throw error;
    }
  };
}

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
  const write = deps.factoryLog ?? writeFactoryLog;
  const runStage = loggedStage(deps, issue.id);
  for (let attempt = 0; attempt <= deps.retries; attempt++) {
    const implement = await runStage({
      name: "implementer",
      promptFile: promptPath("implement"),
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

    const review = await runStage({
      name: "reviewer",
      promptFile: promptPath("review"),
      promptArgs: { BRANCH: issue.branch },
    });
    commits = [...commits, ...review.commits];

    write({
      type: "start",
      step: "gates",
      ticket: issue.id,
      text: "running gates",
    });
    verdicts = runGates(deps.gateInput(issue), deps.gates);
    deps.onVerdicts?.(verdicts);
    for (const verdict of verdicts) {
      write({
        type: "progress",
        kind: "test",
        step: "gates",
        ticket: issue.id,
        text: formatVerdict(issue.id, verdict),
      });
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
    promptFile: promptPath("merge"),
    promptArgs: {
      BRANCHES: issues.map((i) => `- ${i.branch}`).join("\n"),
      ISSUES: issues.map((i) => `- ${i.id}: ${i.title}`).join("\n"),
    },
  });
}

export async function runMergeSurvivingWatchdog<Result extends StageResult>(
  deps: { runStage: (call: StageCall) => Promise<Result> },
  issues: Issue[],
  log: (line: string) => void = console.log,
): Promise<Result | undefined> {
  try {
    return await runMerge(deps, issues);
  } catch (error) {
    if (!isWatchdogFailure(error)) throw error;
    log(
      `merger stopped by the watchdog; the loop goes on to the next round: ${error instanceof Error ? error.message : String(error)}`,
    );
    return undefined;
  }
}
