import { describe, expect, it } from "vitest";
import {
  lineStartOffset,
  loadBuilderMode,
  type ModeStorage,
  otherUnit,
  saveBuilderMode,
} from "./builderMode.js";

const memory = (): ModeStorage => {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
};

describe("builder mode", () => {
  it("starts in Visual mode and remembers the Rider's choice", () => {
    const storage = memory();
    expect(loadBuilderMode(storage)).toBe("visual");
    saveBuilderMode(storage, "text");
    expect(loadBuilderMode(storage)).toBe("text");
    saveBuilderMode(storage, "visual");
    expect(loadBuilderMode(storage)).toBe("visual");
  });
  it("copes with no storage", () => {
    saveBuilderMode(null, "text");
    expect(loadBuilderMode(null)).toBe("visual");
  });
});

describe("Fix in Text mode", () => {
  it("opens at the start of the error line", () => {
    const text = "Warmup\n-10m 60%\n-bad\n";
    expect(lineStartOffset(text, 1)).toBe(0);
    expect(lineStartOffset(text, 3)).toBe(text.indexOf("-bad"));
    expect(lineStartOffset(text, 99)).toBe(text.length);
  });
});

describe("power shown beside a target", () => {
  it("shows the other unit using the Profile FTP", () => {
    expect(otherUnit(80, "%", 250)).toBe("200 W");
    expect(otherUnit(200, "w", 250)).toBe("80%");
    expect(otherUnit(80, "%", null)).toBeNull();
  });
});
