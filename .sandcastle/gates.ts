export type Verdict = { gate: string; pass: boolean; reason: string };

export type GateInput = { issueId: string; reviewComment: string };

export type Gate = {
  name: string;
  check: (input: GateInput) => Omit<Verdict, "gate">;
};

const UNSEEN_PATTERN =
  /not rendered|code[- ]reading only|read(?:ing)? the code only/i;

export const screensSeenGate: Gate = {
  name: "screens-seen",
  check({ reviewComment }) {
    if (!reviewComment.trim()) {
      return { pass: false, reason: "no 'Screens seen:' review comment found" };
    }
    const unseen = reviewComment
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => UNSEEN_PATTERN.test(line));
    if (unseen.length > 0) {
      return {
        pass: false,
        reason: `states not seen: ${unseen.join(" | ")}`,
      };
    }
    return { pass: true, reason: "every screen state was rendered and seen" };
  },
};

export const gates: Gate[] = [screensSeenGate];

export function runGates(
  input: GateInput,
  registered: Gate[] = gates,
): Verdict[] {
  const verdicts: Verdict[] = [];
  for (const gate of registered) {
    const result = gate.check(input);
    verdicts.push({ gate: gate.name, ...result });
    if (!result.pass) break;
  }
  return verdicts;
}

export function formatVerdict(issueId: string, verdict: Verdict): string {
  const word = verdict.pass ? "PASS" : "FAIL";
  return `verdict #${issueId} ${verdict.gate} ${word}: ${verdict.reason}`;
}

export function latestScreensSeen(commentBodies: string[]): string {
  const matching = commentBodies.filter((body) =>
    body.trimStart().startsWith("Screens seen:"),
  );
  return matching[matching.length - 1] ?? "";
}

export function failureNotes(verdicts: Verdict[]): string {
  return verdicts
    .filter((v) => !v.pass)
    .map((v) => `Gate ${v.gate} failed: ${v.reason}`)
    .join("\n");
}
