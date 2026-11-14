export interface EditHistory {
  readonly past: readonly string[];
  readonly future: readonly string[];
}

export const EMPTY_EDIT_HISTORY: EditHistory = { past: [], future: [] };

export const MAX_EDIT_HISTORY = 100;

export function recordEdit(history: EditHistory, before: string): EditHistory {
  if (
    history.past[history.past.length - 1] === before &&
    history.future.length === 0
  )
    return history;
  return {
    past: [...history.past, before].slice(-MAX_EDIT_HISTORY),
    future: [],
  };
}

export const canUndo = (h: EditHistory): boolean => h.past.length > 0;
export const canRedo = (h: EditHistory): boolean => h.future.length > 0;

export function undoEdit(
  h: EditHistory,
  current: string,
): { history: EditHistory; text: string } | null {
  const text = h.past[h.past.length - 1];
  if (text === undefined) return null;
  return {
    text,
    history: { past: h.past.slice(0, -1), future: [...h.future, current] },
  };
}

export function redoEdit(
  h: EditHistory,
  current: string,
): { history: EditHistory; text: string } | null {
  const text = h.future[h.future.length - 1];
  if (text === undefined) return null;
  return {
    text,
    history: { past: [...h.past, current], future: h.future.slice(0, -1) },
  };
}
