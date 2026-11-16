export type Verdict = { gate: string; pass: boolean; reason: string };

export type GateInput = {
  issueId: string;
  reviewComment: string;
  ledgerComment?: string;
};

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

const LIFECYCLE_STATES = ["new", "returning", "expired", "revoked"];
const LIFECYCLE_TOUCHES =
  /identity|account|stored[- ]data|storage|auth|sign-?in/i;
const NONE_PATTERN = /^Assumptions ledger:\s*none\b/i;
const PROOF_PATTERN = /\b(?:test|live check):\s*\S+/i;
const NOT_APPLICABLE_PATTERN = /\b(?:n\/a|not applicable):\s*\S+/i;

function bullets(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2).trim());
}

export const assumptionsLedgerGate: Gate = {
  name: "assumptions-ledger",
  check({ ledgerComment = "" }) {
    const ledger = ledgerComment.trim();
    if (!ledger) {
      return {
        pass: false,
        reason:
          "no 'Assumptions ledger:' comment found (write 'Assumptions ledger: none, <why no outside system>' if none is touched)",
      };
    }
    if (NONE_PATTERN.test(ledger)) {
      return { pass: true, reason: "no outside system touched" };
    }
    const problems: string[] = [];
    const lifecycle = new Map<string, string>();
    let entries = 0;
    for (const bullet of bullets(ledger)) {
      const state = LIFECYCLE_STATES.find((s) =>
        new RegExp(`^(?:lifecycle\\s+)?${s}\\s*:`, "i").test(bullet),
      );
      if (state) {
        lifecycle.set(state, bullet);
        continue;
      }
      entries++;
      if (/\bunproven\b/i.test(bullet) || !PROOF_PATTERN.test(bullet)) {
        problems.push(`unproven assumption: ${bullet}`);
      }
    }
    if (entries === 0) problems.push("ledger lists no assumptions");
    const touches = ledger
      .split("\n")
      .filter((line) => /^touches:/i.test(line.trim()))
      .join(" ");
    if (LIFECYCLE_TOUCHES.test(touches)) {
      for (const state of LIFECYCLE_STATES) {
        const line = lifecycle.get(state);
        if (
          !line ||
          !(PROOF_PATTERN.test(line) || NOT_APPLICABLE_PATTERN.test(line))
        ) {
          problems.push(
            `Rider lifecycle state '${state}' has no test against the fake and no stated reason it does not apply`,
          );
        }
      }
    }
    if (problems.length > 0)
      return { pass: false, reason: problems.join(" | ") };
    return { pass: true, reason: "every assumption is proven" };
  },
};

export const gates: Gate[] = [screensSeenGate, assumptionsLedgerGate];

function latestStartingWith(commentBodies: string[], prefix: string): string {
  const matching = commentBodies.filter((body) =>
    body.trimStart().startsWith(prefix),
  );
  return matching[matching.length - 1] ?? "";
}

export function latestLedger(commentBodies: string[]): string {
  return latestStartingWith(commentBodies, "Assumptions ledger:");
}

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
  return latestStartingWith(commentBodies, "Screens seen:");
}

export function failureNotes(verdicts: Verdict[]): string {
  return verdicts
    .filter((v) => !v.pass)
    .map((v) => `Gate ${v.gate} failed: ${v.reason}`)
    .join("\n");
}
