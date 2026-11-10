// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { describe, expect, it } from "vitest";
import {
  canRedo,
  canUndo,
  type EditHistory,
  EMPTY_EDIT_HISTORY,
  recordEdit,
  redoEdit,
  undoEdit,
} from "./index.js";

/** Apply an edit the way the builder does: record the text before, then move to the new text. */
function edit(state: { h: EditHistory; text: string }, next: string) {
  return { h: recordEdit(state.h, state.text), text: next };
}

describe("edit history", () => {
  it("undoes and redoes edits in order", () => {
    let s = { h: EMPTY_EDIT_HISTORY, text: "a" };
    s = edit(s, "b");
    s = edit(s, "c");
    const u1 = undoEdit(s.h, s.text)!;
    expect(u1.text).toBe("b");
    const u2 = undoEdit(u1.history, u1.text)!;
    expect(u2.text).toBe("a");
    expect(undoEdit(u2.history, u2.text)).toBeNull();
    const r1 = redoEdit(u2.history, u2.text)!;
    expect(r1.text).toBe("b");
    expect(redoEdit(r1.history, r1.text)!.text).toBe("c");
  });

  it("clears the redo history on a new edit after an undo", () => {
    let s = { h: EMPTY_EDIT_HISTORY, text: "a" };
    s = edit(s, "b");
    const u = undoEdit(s.h, s.text)!;
    expect(canRedo(u.history)).toBe(true);
    const after = edit({ h: u.history, text: u.text }, "z");
    expect(canRedo(after.h)).toBe(false);
    expect(canUndo(after.h)).toBe(true);
  });

  it("has nothing to undo or redo when empty", () => {
    expect(canUndo(EMPTY_EDIT_HISTORY)).toBe(false);
    expect(redoEdit(EMPTY_EDIT_HISTORY, "a")).toBeNull();
  });

  it("does not record the same edit twice in a row", () => {
    const once = recordEdit(EMPTY_EDIT_HISTORY, "a");
    expect(recordEdit(once, "a")).toBe(once);
  });
});
