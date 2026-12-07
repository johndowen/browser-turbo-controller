import { describe, expect, it } from "vitest";
import {
  DOCK_STORAGE_KEY,
  dockFromPointer,
  readDock,
  saveDock,
} from "./controlBarDock.js";

const memory = (initial: Record<string, string> = {}) => {
  const data = { ...initial };
  return {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
};

describe("control bar dock position", () => {
  it("defaults to the bottom when nothing is stored", () => {
    expect(readDock(memory())).toBe("bottom");
  });
  it("reads a stored top or bottom", () => {
    expect(readDock(memory({ [DOCK_STORAGE_KEY]: "top" }))).toBe("top");
    expect(readDock(memory({ [DOCK_STORAGE_KEY]: "bottom" }))).toBe("bottom");
  });
  it("falls back to the bottom for an unknown value", () => {
    expect(readDock(memory({ [DOCK_STORAGE_KEY]: "left" }))).toBe("bottom");
  });
  it("falls back to the bottom when storage throws or is missing", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => undefined,
    };
    expect(readDock(broken)).toBe("bottom");
    expect(readDock(null)).toBe("bottom");
  });
  it("remembers a choice, and survives storage that refuses writes", () => {
    const m = memory();
    saveDock("top", m);
    expect(readDock(m)).toBe("top");
    expect(() =>
      saveDock("top", {
        getItem: () => null,
        setItem: () => {
          throw new Error("full");
        },
      }),
    ).not.toThrow();
  });
  it("docks by the half of the viewport the pointer ends in", () => {
    expect(dockFromPointer(100, 800)).toBe("top");
    expect(dockFromPointer(500, 800)).toBe("bottom");
  });
});
