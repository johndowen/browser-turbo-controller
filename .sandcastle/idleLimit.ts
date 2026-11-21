export const DEFAULT_IDLE_SECONDS = 600;
export const MERGER_IDLE_SECONDS = 2400;

export function idleSecondsFor(stage: string): number {
  return stage === "merger" ? MERGER_IDLE_SECONDS : DEFAULT_IDLE_SECONDS;
}

export function isIdleTimeout(reason: unknown): boolean {
  const text =
    reason instanceof Error
      ? `${reason.name} ${reason.message}`
      : String(reason ?? "");
  return /AgentIdleTimeoutError|Agent idle for \d+ seconds/i.test(text);
}
