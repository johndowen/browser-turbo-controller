// Claude's usage limit ends a run with an error whose text names the limit.
// The loop treats it as a plain stop, not a crash.
const LIMIT_PATTERN =
  /(usage limit|5-hour limit|hit your limit|limit reached|rate limit|rate_limit)/i;

export function isUsageLimit(reason: unknown): boolean {
  const text =
    reason instanceof Error
      ? `${reason.name} ${reason.message}`
      : String(reason ?? "");
  return LIMIT_PATTERN.test(text);
}

export const USAGE_LIMIT_MESSAGE =
  "Usage limit reached: stopping cleanly. Relaunch the loop after the limit resets; unfinished tickets are picked up again.";

/** Print the one plain line and exit with code 0. */
export function stopForUsageLimit(): never {
  console.log(USAGE_LIMIT_MESSAGE);
  process.exit(0);
}
