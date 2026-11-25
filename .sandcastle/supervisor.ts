import { isUsageLimit } from "./usageLimit.ts";

export const MAX_FAILED_RESTARTS = 3;
export const FIRST_LIMIT_WAIT_MS = 5 * 60_000;
export const MAX_LIMIT_WAIT_MS = 60 * 60_000;

export function limitResetAt(tail: string): Date | undefined {
  const m = /resets? at (\d{4}-\d{2}-\d{2}T[\d:.]+Z?)/i.exec(tail);
  if (!m) return undefined;
  const d = new Date(m[1]);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function nextLimitWait(previousMs: number | undefined): number {
  return Math.min(
    previousMs === undefined ? FIRST_LIMIT_WAIT_MS : previousMs * 2,
    MAX_LIMIT_WAIT_MS,
  );
}

export type SupervisorState = {
  state:
    | "running"
    | "restarting"
    | "finished"
    | "gave-up"
    | "waiting-usage-limit";
  waitingUntil?: string;
  restarts: number;
  failuresInARow: number;
  lastRestartAt?: string;
  lastRestartReason?: string;
  updatedAt: string;
};

export type SupervisorDeps = {
  runLoop: () => Promise<{ code: number; tail: string }>;
  openTickets: () => Promise<number>;
  behindMain: () => Promise<boolean>;
  mergeMain: () => Promise<void>;
  notify: (message: string) => Promise<void>;
  save: (state: SupervisorState) => void;
  log: (line: string) => void;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  maxFailures?: number;
};

export function restartReason(code: number, tail: string): string {
  const line = tail
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^at /.test(l))
    .at(-1);
  return `loop exited with code ${code}${line ? `: ${line.slice(0, 200)}` : ""}`;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((r) => setTimeout(r, ms));

export async function supervise(
  deps: SupervisorDeps,
): Promise<SupervisorState> {
  const now = deps.now ?? (() => new Date());
  const limit = deps.maxFailures ?? MAX_FAILED_RESTARTS;
  const current: SupervisorState = {
    state: "running",
    restarts: 0,
    failuresInARow: 0,
    updatedAt: now().toISOString(),
  };
  const update = (patch: Partial<SupervisorState>) => {
    Object.assign(current, patch, { updatedAt: now().toISOString() });
    deps.save({ ...current });
  };
  let waitMs: number | undefined;
  let limitNotified = false;
  update({});
  for (;;) {
    const before = await deps.openTickets();
    const { code, tail } = await deps.runLoop();
    const left = await deps.openTickets();
    if (left === 0) {
      deps.log("supervisor: no open tickets left, ending");
      update({ state: "finished", failuresInARow: 0 });
      return current;
    }
    if (isUsageLimit(tail)) {
      const resetAt = limitResetAt(tail);
      const known =
        resetAt !== undefined && resetAt.getTime() > now().getTime();
      const ms = known
        ? (resetAt as Date).getTime() - now().getTime()
        : nextLimitWait(waitMs);
      waitMs = known ? undefined : ms;
      const until = new Date(now().getTime() + ms).toISOString();
      update({ state: "waiting-usage-limit", waitingUntil: until });
      deps.log(`supervisor: usage limit reached, waiting until ${until}`);
      if (!limitNotified) {
        limitNotified = true;
        await deps.notify(
          `The factory is waiting for the usage limit to reset (until ${until}) and will resume by itself.`,
        );
      }
      await (deps.sleep ?? defaultSleep)(ms);
      if (known) {
        limitNotified = false;
        await deps.notify(
          "The usage limit has reset: the factory is resuming.",
        );
      }
      update({ state: "running", waitingUntil: undefined });
      continue;
    }
    waitMs = undefined;
    if (limitNotified) {
      limitNotified = false;
      await deps.notify("The factory is resuming after the usage limit.");
    }
    const progressed = code === 0 && left < before;
    const reason = restartReason(code, tail);
    if (progressed) update({ failuresInARow: 0 });
    else update({ failuresInARow: current.failuresInARow + 1 });
    if (current.failuresInARow >= limit) {
      const message = `The factory stopped after ${limit} failed restarts in a row with ${left} ticket(s) open. Last reason: ${reason}`;
      deps.log(`supervisor: ${message}`);
      update({ state: "gave-up", lastRestartReason: reason });
      await deps.notify(message);
      return current;
    }
    let why = reason;
    if (await deps.behindMain()) {
      await deps.mergeMain();
      why = `${reason}; branch was behind main, merged main in`;
    }
    update({
      state: "restarting",
      restarts: current.restarts + 1,
      lastRestartAt: now().toISOString(),
      lastRestartReason: why,
    });
    deps.log(`supervisor: restart ${current.restarts} because ${why}`);
    update({ state: "running" });
  }
}

export function describeState(s: SupervisorState | undefined): string {
  if (!s) return "supervisor: not started";
  if (s.state === "waiting-usage-limit")
    return `supervisor: waiting for the usage limit${s.waitingUntil ? ` until ${s.waitingUntil}` : ""}, ${s.restarts} restart(s)`;
  const last = s.lastRestartAt
    ? `; last restart ${s.lastRestartAt}: ${s.lastRestartReason}`
    : "; no restarts yet";
  return `supervisor: ${s.state}, ${s.restarts} restart(s)${last}`;
}

export function strandedBranches(
  branches: { name: string; mergedIntoHead: boolean; ahead: number }[],
): string[] {
  return branches
    .filter((b) => b.ahead > 0 && !b.mergedIntoHead)
    .map((b) => b.name);
}

export function describeStranded(names: string[]): string {
  if (names.length === 0) return "unmerged ticket branches: none";
  return `unmerged ticket branches (the next run merges them): ${names.join(", ")}`;
}
