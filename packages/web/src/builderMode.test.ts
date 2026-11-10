import { describe, expect, it } from "vitest";
import { lineStartOffset, otherUnit } from "./builderMode.js";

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
