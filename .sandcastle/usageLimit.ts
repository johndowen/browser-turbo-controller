import { writeOutcome } from "./outcome.ts";

export function stopForUsageLimit(
  path: string,
  limit: { resetAt?: string },
): never {
  writeOutcome(path, {
    kind: "usage-limit",
    ...(limit.resetAt ? { resetAt: limit.resetAt } : {}),
  });
  console.log(
    "Usage limit reported by the agent: stopping cleanly. The supervisor waits for the limit to reset and restarts it; unfinished tickets are picked up again.",
  );
  process.exit(0);
}
