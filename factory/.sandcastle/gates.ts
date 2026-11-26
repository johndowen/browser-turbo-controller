import {
  readProjectConfig,
  selectGates,
} from "../scripts/config/projectConfig.mjs";

export type Verdict = { gate: string; pass: boolean; reason: string };

export type RedRun = { file: string; failedWithoutChange: boolean };

export type GateInput = {
  issueId: string;
  redRuns?: RedRun[];
};

export type Gate = {
  name: string;
  check: (input: GateInput) => Omit<Verdict, "gate">;
};

export const redBeforeGreenGate: Gate = {
  name: "red-before-green",
  check({ redRuns }) {
    if (!redRuns || redRuns.length === 0) {
      return { pass: true, reason: "no new or changed test files" };
    }
    const passing = redRuns.filter((r) => !r.failedWithoutChange);
    if (passing.length > 0) {
      return {
        pass: false,
        reason: `checked ${redRuns.length} changed test file(s) against the code before the change; ${passing.length} passed there but must fail: ${passing.map((r) => r.file).join(", ")}`,
      };
    }
    return {
      pass: true,
      reason: `checked ${redRuns.length} changed test file(s) against the code before the change; all failed there`,
    };
  },
};

export const gates: Gate[] = [redBeforeGreenGate];

export function configuredGates(configFile?: string): Gate[] {
  return selectGates(readProjectConfig(configFile), gates);
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function runGates(
  input: GateInput,
  registered: Gate[] = configuredGates(),
): Verdict[] {
  const verdicts: Verdict[] = [];
  for (const gate of registered) {
    let result: Omit<Verdict, "gate">;
    try {
      result = gate.check(input);
    } catch (error) {
      result = { pass: false, reason: `gate threw: ${messageOf(error)}` };
    }
    verdicts.push({ gate: gate.name, ...result });
    if (!result.pass) break;
  }
  return verdicts;
}

export function formatVerdict(issueId: string, verdict: Verdict): string {
  const word = verdict.pass ? "PASS" : "FAIL";
  return `verdict #${issueId} ${verdict.gate} ${word}: ${verdict.reason}`;
}

export function failureNotes(verdicts: Verdict[]): string {
  return verdicts
    .filter((v) => !v.pass)
    .map((v) => `Gate ${v.gate} failed: ${v.reason}`)
    .join("\n");
}
