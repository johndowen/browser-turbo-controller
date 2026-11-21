import { isIdleTimeout } from "./idleLimit.ts";
import type { StageCall, StageResult } from "./loop.ts";

export async function runStageRetryingStall<Result extends StageResult>(
  deps: {
    run: (call: StageCall) => Promise<Result>;
    notify: (message: string) => void;
    ticket: string;
  },
  call: StageCall,
): Promise<Result> {
  try {
    return await deps.run(call);
  } catch (error) {
    if (!isIdleTimeout(error)) throw error;
    deps.notify(
      `#${deps.ticket} ${call.name} went silent; retrying once: ${String(error instanceof Error ? error.message : error)}`,
    );
  }
  try {
    return await deps.run(call);
  } catch (error) {
    if (!isIdleTimeout(error)) throw error;
    const reason = String(error instanceof Error ? error.message : error);
    deps.notify(
      `#${deps.ticket} failed: ${call.name} stayed silent after a retry: ${reason}`,
    );
    throw new Error(
      `ticket #${deps.ticket} marked failed: ${call.name} stayed silent after a retry (${reason})`,
    );
  }
}
