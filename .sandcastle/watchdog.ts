import { parseLine } from "../scripts/factory/factorylog.mjs";
import type { LogEntry } from "./factoryLog.ts";

export function progressTimesFor(
  text: string,
  step: string,
  ticket: string,
  since: number,
): number[] {
  const times: number[] = [];
  for (const line of text.split("\n")) {
    const p = parseLine(line);
    if (
      p?.type === "progress" &&
      p.step === step &&
      p.ticket === (ticket === "-" ? "-" : `#${ticket}`)
    ) {
      const at = Date.parse(p.time);
      if (at >= since) times.push(at);
    }
  }
  return times;
}

export function isWatchdogFailure(reason: unknown): boolean {
  const text = reason instanceof Error ? reason.message : String(reason ?? "");
  return /marked failed: .* twice/.test(text);
}

export type StepName =
  | "planner"
  | "implementer"
  | "reviewer"
  | "merger"
  | "gates"
  | "red-test";

export const SILENCE_SECONDS: Record<StepName, number> = {
  planner: 600,
  implementer: 900,
  reviewer: 900,
  merger: 2400,
  gates: 600,
  "red-test": 600,
};

export const MAX_SECONDS: Record<StepName, number> = {
  planner: 1800,
  implementer: 10800,
  reviewer: 3600,
  merger: 7200,
  gates: 1800,
  "red-test": 900,
};

function settingName(prefix: string, step: StepName): string {
  return `${prefix}_${step.replace("-", "_").toUpperCase()}`;
}

function setting(
  prefix: string,
  step: StepName,
  defaults: Record<StepName, number>,
  env: Record<string, string | undefined>,
): number {
  const value = Number(env[settingName(prefix, step)]);
  return Number.isFinite(value) && value > 0 ? value : defaults[step];
}

export function silenceSecondsFor(
  step: StepName,
  env: Record<string, string | undefined> = process.env,
): number {
  return setting("FACTORY_SILENCE_SECONDS", step, SILENCE_SECONDS, env);
}

export function maxSecondsFor(
  step: StepName,
  env: Record<string, string | undefined> = process.env,
): number {
  return setting("FACTORY_MAX_SECONDS", step, MAX_SECONDS, env);
}

export type WatchdogDeps<Result> = {
  step: StepName;
  ticket: string;
  run: (signal: AbortSignal) => Promise<Result>;
  progressTimes: () => number[];
  removeSandbox: () => Promise<void>;
  write: (entry: LogEntry) => void;
  now?: () => number;
  pollMs?: number;
  silenceMs?: number;
  maxMs?: number;
};

export class StepStopped extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StepStopped";
  }
}

async function runOnce<Result>(
  deps: WatchdogDeps<Result>,
): Promise<Result | StepStopped> {
  const now = deps.now ?? Date.now;
  const silenceMs = deps.silenceMs ?? silenceSecondsFor(deps.step) * 1000;
  const maxMs = deps.maxMs ?? maxSecondsFor(deps.step) * 1000;
  const startedAt = now();
  const controller = new AbortController();
  let timer: ReturnType<typeof setInterval> | undefined;
  const stopped = new Promise<StepStopped>((resolve) => {
    timer = setInterval(() => {
      const at = now();
      const last = Math.max(startedAt, ...deps.progressTimes());
      if (at - startedAt >= maxMs) {
        resolve(
          new StepStopped(
            `${deps.step} ran past its maximum of ${Math.round(maxMs / 1000)}s`,
          ),
        );
      } else if (at - last >= silenceMs) {
        const started = deps.progressTimes().length > 0;
        resolve(
          new StepStopped(
            `${deps.step} ${started ? "wrote no progress line" : "never started"} within ${Math.round(silenceMs / 1000)}s`,
          ),
        );
      }
    }, deps.pollMs ?? 1000);
  });
  const running = deps.run(controller.signal).catch((error) => {
    if (controller.signal.aborted) return new Promise<never>(() => {});
    throw error;
  });
  try {
    const outcome = await Promise.race([running, stopped]);
    if (outcome instanceof StepStopped) {
      controller.abort();
      deps.write({
        type: "output",
        step: deps.step,
        ticket: deps.ticket,
        text: `watchdog stop: ${outcome.message}`,
      });
      try {
        await deps.removeSandbox();
        deps.write({
          type: "output",
          step: deps.step,
          ticket: deps.ticket,
          text: "watchdog kill: sandbox removed",
        });
      } catch (error) {
        deps.write({
          type: "output",
          step: deps.step,
          ticket: deps.ticket,
          text: `watchdog kill: sandbox removal failed: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }
    return outcome;
  } finally {
    clearInterval(timer);
  }
}

export async function runWatched<Result>(
  deps: WatchdogDeps<Result>,
): Promise<Result> {
  const first = await runOnce(deps);
  if (!(first instanceof StepStopped)) return first;
  deps.write({
    type: "output",
    step: deps.step,
    ticket: deps.ticket,
    text: `watchdog restart: retrying once after: ${first.message}`,
  });
  const second = await runOnce(deps);
  if (!(second instanceof StepStopped)) return second;
  const message = `ticket #${deps.ticket} marked failed: ${second.message} twice`;
  deps.write({
    type: "output",
    step: deps.step,
    ticket: deps.ticket,
    text: `watchdog failed: ${message}`,
  });
  throw new Error(message);
}

export function runRedTest(
  execute: (timeoutMs: number) => void,
  file: string,
  ticket: string,
  write: (entry: LogEntry) => void,
  timeoutMs: number = maxSecondsFor("red-test") * 1000,
): { file: string; failedWithoutChange: boolean } {
  write({
    type: "start",
    step: "red-test",
    ticket,
    text: `${file} limit ${Math.round(timeoutMs / 1000)}s`,
  });
  try {
    execute(timeoutMs);
    return { file, failedWithoutChange: false };
  } catch (error) {
    const timedOut =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ETIMEDOUT";
    if (timedOut) {
      write({
        type: "output",
        step: "red-test",
        ticket,
        text: `watchdog stop: ${file} exceeded ${Math.round(timeoutMs / 1000)}s, counted as failing without the change`,
      });
    }
    return { file, failedWithoutChange: true };
  }
}

export function createFailureTracker() {
  const failed = new Set<string>();
  return {
    fail: (ticket: string) => void failed.add(ticket),
    pass: (ticket: string) => void failed.delete(ticket),
    get runFailed() {
      return failed.size > 0;
    },
  };
}
