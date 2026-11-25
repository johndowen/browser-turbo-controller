import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type Role = "planner" | "implementer" | "reviewer" | "merger" | "fixer";

export type Tokens = {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
};

export type AgentRun = Tokens & {
  ticket: string | null;
  role: Role;
  attempt: number;
  costUsd: number;
  durationSeconds: number;
  outcome: "ok" | "failed";
};

export type Totals = Tokens & {
  runs: number;
  costUsd: number;
  durationSeconds: number;
};

export const RATES_PER_MILLION: Record<string, Tokens> = {
  "claude-opus-5-5": { input: 5, cacheRead: 0.5, cacheWrite: 6.25, output: 25 },
  "claude-sonnet-5-5": {
    input: 3,
    cacheRead: 0.3,
    cacheWrite: 3.75,
    output: 15,
  },
};

export function agentRunsFile(): string {
  return (
    process.env.FACTORY_AGENT_RUNS || join(homedir(), "factory-runs.jsonl")
  );
}

export function costOf(model: string, tokens: Tokens): number {
  const rate = RATES_PER_MILLION[model];
  if (!rate) return 0;
  const usd =
    (tokens.input * rate.input +
      tokens.cacheRead * rate.cacheRead +
      tokens.cacheWrite * rate.cacheWrite +
      tokens.output * rate.output) /
    1_000_000;
  return Math.round(usd * 10000) / 10000;
}

const ZERO: Tokens = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 };

export function addTokens(list: Tokens[]): Tokens {
  const sum = { ...ZERO };
  for (const t of list) {
    sum.input += t.input;
    sum.cacheRead += t.cacheRead;
    sum.cacheWrite += t.cacheWrite;
    sum.output += t.output;
  }
  return sum;
}

export function sessionTokens(text: string): Tokens {
  const byMessage = new Map<string, Tokens>();
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let entry: {
      uuid?: string;
      type?: string;
      message?: {
        id?: string;
        usage?: Record<string, number | undefined>;
      };
    };
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const usage = entry?.message?.usage;
    if (!entry.message || entry?.type !== "assistant" || !usage) continue;
    byMessage.set(entry.message.id ?? entry.uuid ?? line, {
      input: usage.input_tokens ?? 0,
      cacheRead: usage.cache_read_input_tokens ?? 0,
      cacheWrite: usage.cache_creation_input_tokens ?? 0,
      output: usage.output_tokens ?? 0,
    });
  }
  return addTokens([...byMessage.values()]);
}

type Iteration = {
  sessionFilePath?: string;
  usage?: {
    inputTokens: number;
    cacheCreationInputTokens: number;
    cacheReadInputTokens: number;
    outputTokens: number;
  };
};

export function iterationsOf(source: unknown): Iteration[] {
  const s = source as { iterations?: Iteration[]; result?: unknown } | null;
  if (Array.isArray(s?.iterations)) return s.iterations;
  const inner = s?.result as { iterations?: Iteration[] } | undefined;
  return Array.isArray(inner?.iterations) ? inner.iterations : [];
}

export function tokensOfIterations(
  iterations: Iteration[],
  read: (path: string) => string = (p) => readFileSync(p, "utf8"),
): Tokens {
  return addTokens(
    iterations.map((it) => {
      if (it.sessionFilePath) {
        try {
          return sessionTokens(read(it.sessionFilePath));
        } catch {}
      }
      return {
        input: it.usage?.inputTokens ?? 0,
        cacheRead: it.usage?.cacheReadInputTokens ?? 0,
        cacheWrite: it.usage?.cacheCreationInputTokens ?? 0,
        output: it.usage?.outputTokens ?? 0,
      };
    }),
  );
}

export function recordRun(run: AgentRun, file = agentRunsFile()): void {
  appendFileSync(file, `${JSON.stringify(run)}\n`);
}

export function readRuns(file = agentRunsFile()): AgentRun[] {
  if (!existsSync(file)) return [];
  const runs: AgentRun[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      runs.push(JSON.parse(line));
    } catch {}
  }
  return runs;
}

export function sumRuns(runs: AgentRun[]): Totals {
  const t: Totals = { ...ZERO, runs: 0, costUsd: 0, durationSeconds: 0 };
  for (const r of runs) {
    t.runs++;
    t.input += r.input;
    t.cacheRead += r.cacheRead;
    t.cacheWrite += r.cacheWrite;
    t.output += r.output;
    t.costUsd += r.costUsd;
    t.durationSeconds += r.durationSeconds;
  }
  t.costUsd = Math.round(t.costUsd * 10000) / 10000;
  return t;
}

export function totalsFor(runs: AgentRun[], ticket: string): Totals {
  return sumRuns(runs.filter((r) => r.ticket === ticket));
}

const line = (label: string, t: Totals) =>
  `  ${label}: ${t.runs} run(s), in ${t.input}, out ${t.output}, cache read ${t.cacheRead}, cache write ${t.cacheWrite}, $${t.costUsd.toFixed(2)}`;

export function summaryLines(runs: AgentRun[]): string[] {
  const lines: string[] = ["agent cost by ticket:"];
  const tickets = [
    ...new Set(runs.filter((r) => r.ticket).map((r) => r.ticket as string)),
  ];
  for (const ticket of tickets) {
    const own = runs.filter((r) => r.ticket === ticket);
    lines.push(line(`#${ticket} total`, sumRuns(own)));
    for (const role of [...new Set(own.map((r) => r.role))]) {
      lines.push(
        line(`  ${role}`, sumRuns(own.filter((r) => r.role === role))),
      );
    }
  }
  const none = runs.filter((r) => !r.ticket);
  for (const role of [...new Set(none.map((r) => r.role))]) {
    lines.push(
      line(`no ticket, ${role}`, sumRuns(none.filter((r) => r.role === role))),
    );
  }
  if (lines.length === 1) lines.push("  (no agent runs recorded yet)");
  lines.push(line("all runs", sumRuns(runs)));
  return lines;
}

if (process.argv[1]?.endsWith("agentRuns.ts")) {
  for (const l of summaryLines(readRuns())) console.log(l);
}
