import { describe, expect, it, vi } from "vitest";
import {
  arrowStep,
  clampPosition,
  clearOfControls,
  coversControl,
  DOCK_POSITION_KEY,
  loadPosition,
  panelOpensAbove,
  parsePosition,
  savePosition,
} from "./musicDockPosition.js";

const bounds = {
  width: 300,
  height: 56,
  viewportWidth: 390,
  viewportHeight: 800,
};

describe("music dock position", () => {
  it("keeps the player fully on the screen when dragged past an edge", () => {
    expect(clampPosition({ x: -50, y: 900 }, bounds)).toEqual({ x: 0, y: 744 });
    expect(clampPosition({ x: 500, y: -5 }, bounds)).toEqual({ x: 90, y: 0 });
  });

  it("pulls the player back into view after a resize or rotation", () => {
    const rotated = { ...bounds, viewportWidth: 800, viewportHeight: 390 };
    expect(clampPosition({ x: 90, y: 744 }, rotated)).toEqual({
      x: 90,
      y: 334,
    });
  });

  it("moves by a step for each arrow key and ignores other keys", () => {
    expect(arrowStep("ArrowLeft")).toEqual({ x: -16, y: 0 });
    expect(arrowStep("ArrowDown")).toEqual({ x: 0, y: 16 });
    expect(arrowStep("a")).toBeNull();
  });

  it("treats a missing or unreadable saved position as none, for the lower-right corner", () => {
    expect(parsePosition(null)).toBeNull();
    expect(parsePosition("{bad")).toBeNull();
    expect(parsePosition('{"x":"a","y":1}')).toBeNull();
    expect(parsePosition('{"x":10,"y":20}')).toEqual({ x: 10, y: 20 });
  });

  it("remembers the position on this device", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });
    savePosition({ x: 3, y: 4 });
    expect(store.get(DOCK_POSITION_KEY)).toBe('{"x":3,"y":4}');
    expect(loadPosition()).toEqual({ x: 3, y: 4 });
  });

  it("opens the panel above in the lower half and below in the upper half", () => {
    expect(panelOpensAbove(null, 56, 800)).toBe(true);
    expect(panelOpensAbove({ x: 0, y: 600 }, 56, 800)).toBe(true);
    expect(panelOpensAbove({ x: 0, y: 100 }, 56, 800)).toBe(false);
  });
});

describe("clearOfControls", () => {
  const b = { width: 100, height: 40, viewportWidth: 400, viewportHeight: 300 };
  const hide = { left: 300, top: 250, right: 380, bottom: 290 };

  it("moves a player that covers a control clear of it", () => {
    const moved = clearOfControls({ x: 290, y: 255 }, b, [hide]);
    expect(coversControl(moved, b, [hide])).toBe(false);
  });

  it("leaves a clear position alone", () => {
    expect(clearOfControls({ x: 10, y: 10 }, b, [hide])).toEqual({
      x: 10,
      y: 10,
    });
  });
});
