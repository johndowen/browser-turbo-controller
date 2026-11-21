export type Verdict = { gate: string; pass: boolean; reason: string };

export type RedRun = { file: string; failedWithoutChange: boolean };

export type GateInput = {
  issueId: string;
  reviewComment: string;
  ticketBody?: string;
  traceComment?: string;
  redRuns?: RedRun[];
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
          "no line starting 'Assumptions ledger:' found in any ticket comment (every ticket needs one: write 'Assumptions ledger: none, <why no outside system>' if none is touched)",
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

function latestStartingWith(commentBodies: string[], prefix: string): string {
  const matching = commentBodies.filter((body) =>
    body.trimStart().startsWith(prefix),
  );
  return matching[matching.length - 1] ?? "";
}

export function latestLedger(commentBodies: string[]): string {
  const found = commentBodies.flatMap((body) => {
    const lines = body.split("\n");
    const at = lines.findIndex((l) => /^\s*Assumptions ledger:/i.test(l));
    return at >= 0 ? [lines.slice(at).join("\n").trimStart()] : [];
  });
  return found[found.length - 1] ?? "";
}

const CRITERIA_HEADING = /^##\s+(?:Acceptance criteria|Criteria)\s*$/im;

const CRITERION_LINE = /^\s*(?:[-*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*\S)/;

export function acceptanceCriteria(ticketBody: string): string[] {
  const start = ticketBody.search(CRITERIA_HEADING);
  if (start < 0) return [];
  const rest = ticketBody.slice(start).split("\n").slice(1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return (end < 0 ? rest : rest.slice(0, end))
    .map((line) => line.match(CRITERION_LINE)?.[1])
    .filter((c): c is string => c !== undefined);
}

type TraceRow = { criterion: string; test: string };

export function parseTraceRows(trace: string): TraceRow[] {
  return trace
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("-") || line.startsWith("|"))
    .map((line) => {
      const m = line.match(/^[-|]\s*(.*?)\s*\|\s*test:\s*(.*?)\s*\|?$/i);
      return m ? { criterion: m[1] ?? "", test: m[2] ?? "" } : undefined;
    })
    .filter((r): r is TraceRow => r !== undefined);
}

const NO_TEST = /^(none|n\/a|-|tbd|unknown|unproven)?$/i;

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w.length > 0)
    .map((w) => (w.length > 3 ? w.replace(/(?:es|s)$/, "") : w));

const norm = (text: string) => words(text).join(" ");

function sameCriterion(criterion: string, listed: string): boolean {
  const wanted = norm(criterion);
  const row = norm(listed);
  if (row.length === 0) return false;
  if (wanted.includes(row) || row.includes(wanted)) return true;
  const a = new Set(words(criterion));
  const b = new Set(words(listed));
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  if (small.size < 3) return false;
  let shared = 0;
  for (const w of small) if (large.has(w)) shared++;
  return shared / small.size >= 0.8 && shared / large.size >= 0.6;
}

export const traceabilityGate: Gate = {
  name: "traceability",
  check({ ticketBody = "", traceComment = "" }) {
    const criteria = acceptanceCriteria(ticketBody);
    if (criteria.length === 0) {
      return {
        pass: true,
        reason:
          "ticket lists no criteria under '## Acceptance criteria' or '## Criteria', so there is nothing to trace",
      };
    }
    if (!traceComment.trim()) {
      return {
        pass: false,
        reason:
          "no 'Traceability:' comment: add one row per criterion, '- <criterion> | test: <named test>'",
      };
    }
    const rows = parseTraceRows(traceComment);
    const missing = criteria.filter((criterion) => {
      const row = rows.find((r) => sameCriterion(criterion, r.criterion));
      return !row || NO_TEST.test(row.test.trim());
    });
    if (missing.length > 0) {
      return {
        pass: false,
        reason: `criteria with no named test: ${missing.join(" | ")}`,
      };
    }
    return {
      pass: true,
      reason: `${criteria.length} criteria each have a named test`,
    };
  },
};

const RIDER_FACING = /^\s*(?:-\s*)?rider-facing:\s*yes/im;

export const riderScenariosGate: Gate = {
  name: "rider-scenarios",
  check({ reviewComment, traceComment = "" }) {
    const riderFacing =
      RIDER_FACING.test(traceComment) ||
      (reviewComment.trim() !== "" &&
        !/^Screens seen:\s*none/i.test(reviewComment.trim()));
    if (!riderFacing) {
      return { pass: true, reason: "not a Rider-facing feature" };
    }
    const rows = parseTraceRows(traceComment);
    const has = (word: RegExp) =>
      rows.some((r) => word.test(`${r.criterion} ${r.test}`));
    const absent = [
      has(/new[- ]rider/i) ? "" : "new Rider",
      has(/returning[- ]rider/i) ? "" : "returning Rider",
    ].filter(Boolean);
    if (absent.length > 0) {
      return {
        pass: false,
        reason: `Rider-facing feature has no test scenario for: ${absent.join(", ")}`,
      };
    }
    return { pass: true, reason: "new Rider and returning Rider both tested" };
  },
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
        reason: `tests pass without the change: ${passing.map((r) => r.file).join(", ")}`,
      };
    }
    return {
      pass: true,
      reason: "every changed test fails without the change",
    };
  },
};

export const gates: Gate[] = [
  screensSeenGate,
  redBeforeGreenGate,
  traceabilityGate,
  riderScenariosGate,
  assumptionsLedgerGate,
];

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function runGates(
  input: GateInput,
  registered: Gate[] = gates,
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

export function latestScreensSeen(commentBodies: string[]): string {
  return latestStartingWith(commentBodies, "Screens seen:");
}

export function failureNotes(verdicts: Verdict[]): string {
  return verdicts
    .filter((v) => !v.pass)
    .map((v) => `Gate ${v.gate} failed: ${v.reason}`)
    .join("\n");
}

export function latestTraceability(commentBodies: string[]): string {
  const matching = commentBodies.filter((body) =>
    body.trimStart().startsWith("Traceability:"),
  );
  return matching[matching.length - 1] ?? "";
}
