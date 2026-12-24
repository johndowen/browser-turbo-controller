export const MAX_TRIES = 3;

export const triesLeft = (tried: number): boolean => tried < MAX_TRIES;

export const backoffMs = (failures: number): number =>
  Math.min(5_000 * 2 ** Math.max(0, failures - 1), 300_000);

export type SaveAnswer<T> =
  | { kind: "saved"; value: T }
  | { kind: "failed" }
  | { kind: "refused"; reason: string };

export type SaveResult<T> =
  | { ok: true; value: T }
  | { ok: false; refused: false }
  | { ok: false; refused: true; reason: string };

export const saveWithTries = async <T>(
  attempt: () => Promise<SaveAnswer<T>>,
  deps: { wait: (ms: number) => Promise<void> },
): Promise<SaveResult<T>> => {
  for (let tried = 0; triesLeft(tried); ) {
    let answer: SaveAnswer<T>;
    try {
      answer = await attempt();
    } catch {
      answer = { kind: "failed" };
    }
    tried += 1;
    if (answer.kind === "saved") return { ok: true, value: answer.value };
    if (answer.kind === "refused")
      return { ok: false, refused: true, reason: answer.reason };
    if (triesLeft(tried)) await deps.wait(backoffMs(tried));
  }
  return { ok: false, refused: false };
};
