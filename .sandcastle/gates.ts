export type Verdict = { gate: string; pass: boolean; reason: string };

export type RedRun = { file: string; failedWithoutChange: boolean };

export type GateInput = {
  issueId: string;
  reviewComment: string;
  ticketBody?: string;
  traceComment?: string;
  redRuns?: RedRun[];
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

export function acceptanceCriteria(ticketBody: string): string[] {
  const start = ticketBody.search(/^##\s+Acceptance criteria/im);
  if (start < 0) return [];
  const rest = ticketBody.slice(start).split("\n").slice(1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return (end < 0 ? rest : rest.slice(0, end))
    .map((line) => line.match(/^\s*[-*]\s+\[[ xX]\]\s+(.*\S)/)?.[1])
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

const norm = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export const traceabilityGate: Gate = {
  name: "traceability",
  check({ ticketBody = "", traceComment = "" }) {
    const criteria = acceptanceCriteria(ticketBody);
    if (criteria.length === 0) {
      return { pass: true, reason: "ticket has no acceptance criteria" };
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
      const wanted = norm(criterion);
      const row = rows.find((r) => {
        const listed = norm(r.criterion);
        return (
          listed.length > 0 &&
          (wanted.includes(listed) || listed.includes(wanted))
        );
      });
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
];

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

export function latestTraceability(commentBodies: string[]): string {
  const matching = commentBodies.filter((body) =>
    body.trimStart().startsWith("Traceability:"),
  );
  return matching[matching.length - 1] ?? "";
}
