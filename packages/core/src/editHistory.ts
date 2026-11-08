/**
 * One undo and redo history for visual edits and pattern changes. It holds
 * notation text snapshots, so it survives switching between Visual and Text
 * mode. Typing in Text mode is not recorded; the browser's own undo handles it.
 */
export interface EditHistory {
  /** Texts before each edit, oldest first. */
  readonly past: readonly string[];
  /** Texts undone, the next redo last. */
  readonly future: readonly string[];
}

export const EMPTY_EDIT_HISTORY: EditHistory = { past: [], future: [] };

/** The most edits remembered. */
export const MAX_EDIT_HISTORY = 100;

/** Record an edit that turned `before` into something new. A new edit clears the redo history. */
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

/** Step back from `current`; null when there is nothing to undo. */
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

/** Step forward from `current`; null when there is nothing to redo. */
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
