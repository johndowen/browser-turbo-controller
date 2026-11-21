import {
  type Gate,
  latestLedger,
  latestScreensSeen,
  latestTraceability,
  gates as registeredGates,
} from "./gates.ts";
import {
  checkPrompt,
  type Issue,
  type LoopDeps,
  runMerge,
  runTicket,
  type StageCall,
} from "./loop.ts";

export const fixtureIssue: Issue = {
  id: "0",
  title: "Fixture ticket",
  branch: "sandcastle/issue-0",
};

const fixtureBody = `## Acceptance criteria

- [ ] The fixture criterion holds
`;

const fixtureComments = [
  "Screens seen: none, the fixture has no screen",
  "Traceability:\n- The fixture criterion holds | test: fixture test",
  "Assumptions ledger: none, fixture touches no outside system",
];

export type SmokeOptions = {
  gates?: Gate[];
  readPrompt?: (file: string) => string;
};

export async function smoke(options: SmokeOptions = {}): Promise<string[]> {
  const stages: string[] = [];
  const gateList = options.gates ?? registeredGates;
  const runStage = async (call: StageCall) => {
    try {
      checkPrompt(call.promptFile, call.promptArgs, options.readPrompt);
    } catch (error) {
      throw new Error(
        `smoke: stage ${call.name} broke: ${error instanceof Error ? error.message : error}`,
      );
    }
    stages.push(call.name);
    return { commits: call.name === "reviewer" ? [] : [{ sha: "stub" }] };
  };
  const deps: LoopDeps = {
    runStage,
    retries: 0,
    gateInput: (issue) => ({
      issueId: issue.id,
      reviewComment: latestScreensSeen(fixtureComments),
      ledgerComment: latestLedger(fixtureComments),
      ticketBody: fixtureBody,
      traceComment: latestTraceability(fixtureComments),
      redRuns: [{ file: "fixture.test.ts", failedWithoutChange: true }],
    }),
  };

  await runStage({
    name: "planner",
    promptFile: "./.sandcastle/plan-prompt.md",
  });
  const { commits, verdicts } = await runTicket(deps, fixtureIssue).catch(
    (error: unknown) => {
      throw new Error(
        `smoke: stage gates broke: ${error instanceof Error ? error.message : error}`,
      );
    },
  );
  const ran = verdicts.map((v) => v.gate);
  const skipped = gateList.map((g) => g.name).filter((n) => !ran.includes(n));
  if (skipped.length > 0) {
    throw new Error(`smoke: gates did not run: ${skipped.join(", ")}`);
  }
  if (commits.length === 0) throw new Error("smoke: no commits to merge");
  await runMerge(deps, [fixtureIssue]);
  return stages;
}

export async function smokeBlockers(): Promise<string[]> {
  try {
    await smoke();
    return [];
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
}

if (process.argv[1]?.endsWith("smoke.ts")) {
  const blockers = await smokeBlockers();
  if (blockers.length > 0) {
    for (const b of blockers) console.error(b);
    process.exit(1);
  }
  console.log("smoke: plan, implement, review, every gate and merge ok");
}
