export const MAX_TRIES = 3;

export const triesLeft = (tried: number): boolean => tried < MAX_TRIES;

export type SaveAnswer<T> =
  | { kind: "saved"; value: T }
  | { kind: "failed" }
  | { kind: "refused"; reason: string };

export type SaveResult<T> =
  | { ok: true; value: T }
  | { ok: false; refused: false }
  | { ok: false; refused: true; reason: string };
