import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export type FactoryOutcome =
  | { kind: "all-done" }
  | { kind: "tickets-failed"; failed: number }
  | { kind: "usage-limit"; resetAt?: string }
  | { kind: "needs-owner"; reason: string }
  | { kind: "interrupted"; reason: string };

export function assertNever(value: never): never {
  throw new Error(`unhandled outcome: ${JSON.stringify(value)}`);
}

export function outcomeFile(slug: string): string {
  return join(homedir(), ".factory-supervisor", `${slug}.outcome.json`);
}

const interrupted = (reason: string): FactoryOutcome => ({
  kind: "interrupted",
  reason,
});

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

export function parseOutcome(raw: unknown): FactoryOutcome {
  if (typeof raw !== "object" || raw === null)
    return interrupted("the outcome record is not an object");
  const r = raw as Record<string, unknown>;
  switch (r.kind) {
    case "all-done":
      return { kind: "all-done" };
    case "tickets-failed":
      return typeof r.failed === "number" && Number.isInteger(r.failed)
        ? { kind: "tickets-failed", failed: r.failed }
        : interrupted("the outcome record is missing the failed count");
    case "usage-limit":
      if (r.resetAt === undefined) return { kind: "usage-limit" };
      return isIsoDate(r.resetAt)
        ? { kind: "usage-limit", resetAt: r.resetAt }
        : interrupted("the outcome record has an unreadable reset time");
    case "needs-owner":
      return typeof r.reason === "string"
        ? { kind: "needs-owner", reason: r.reason }
        : interrupted("the outcome record is missing the reason");
    case "interrupted":
      return typeof r.reason === "string"
        ? { kind: "interrupted", reason: r.reason }
        : interrupted("the outcome record is missing the reason");
    default:
      return interrupted("the outcome record has an unknown outcome");
  }
}

export function readOutcome(path: string): FactoryOutcome {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return interrupted("no readable outcome record: the loop did not finish");
  }
  try {
    return parseOutcome(JSON.parse(text));
  } catch {
    return interrupted("no readable outcome record: it is not valid JSON");
  }
}

export function writeOutcome(path: string, outcome: FactoryOutcome): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(outcome));
}

export function describeOutcome(outcome: FactoryOutcome): string {
  switch (outcome.kind) {
    case "all-done":
      return "last run: all tickets done";
    case "tickets-failed":
      return `last run: ${outcome.failed} ticket(s) failed`;
    case "usage-limit":
      return `last run: usage limit${outcome.resetAt ? `, resets at ${outcome.resetAt}` : ", reset time unknown"}`;
    case "needs-owner":
      return `last run: needs the owner: ${outcome.reason}`;
    case "interrupted":
      return `last run: interrupted: ${outcome.reason}`;
    default:
      return assertNever(outcome);
  }
}

export type AgentLimit = { resetAt?: string };

export function createLimitWatch() {
  let found: AgentLimit | undefined;
  return {
    observe(line: string) {
      if (!line.startsWith("{")) return;
      let obj: {
        type?: unknown;
        rate_limit_info?: { status?: unknown; resetsAt?: unknown };
      };
      try {
        obj = JSON.parse(line);
      } catch {
        return;
      }
      if (obj.type !== "rate_limit_event") return;
      const info = obj.rate_limit_info;
      if (info?.status !== "rejected") return;
      const at = info.resetsAt;
      found =
        typeof at === "number" && Number.isFinite(at)
          ? { resetAt: new Date(at * 1000).toISOString() }
          : {};
    },
    limit: () => found,
  };
}

export const limitWatch = createLimitWatch();

export function watchAgentLimit<
  P extends { parseStreamLine(line: string): unknown },
>(provider: P): P {
  return {
    ...provider,
    parseStreamLine(line: string) {
      limitWatch.observe(line);
      return provider.parseStreamLine(line);
    },
  };
}
