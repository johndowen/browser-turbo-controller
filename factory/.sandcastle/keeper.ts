export const STUCK_MARK = "watchdog failed:";

export type ReporterDeps = {
  notifyAlive: () => void;
  now?: () => number;
  silenceMs?: number;
};

export function createReporter(deps: ReporterDeps) {
  const now = deps.now ?? Date.now;
  const silenceMs = deps.silenceMs ?? 300_000;
  let lastOutput = now();
  let stuck = false;
  return {
    sawOutput(text: string) {
      lastOutput = now();
      if (text.includes(STUCK_MARK)) stuck = true;
    },
    tick(): boolean {
      if (stuck || now() - lastOutput >= silenceMs) return false;
      deps.notifyAlive();
      return true;
    },
  };
}
