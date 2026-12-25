import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (f) =>
  readFileSync(new URL(`../../e2e/${f}`, import.meta.url), "utf8");

const unpressed = (src, box) => {
  const lines = src.split("\n");
  return lines.flatMap((l, i) => {
    const m = l.match(
      /(\w+|getByRole\("spinbutton", \{ name: "(\w+)" \}\))\.fill\(/,
    );
    if (!m || (box && !l.includes(box))) return [];
    return /press\("Enter"\)/.test(lines[i + 1] ?? "") ? [] : [i + 1];
  });
};

describe("1968-S1 Weight typed then Enter saves the Profile", () => {
  it("1968-S1 every fill on a Profile box in settings-autosave is followed by Enter", () => {
    const src = read("settings-autosave.spec.ts");
    expect(src).toMatch(/1968-S1 /);
    expect(unpressed(src)).toEqual([]);
  });
});

describe("1968-S2 FTP typed then Enter saves the Profile", () => {
  it("1968-S2 FTP fill in workouts.spec is followed by Enter", () => {
    const src = read("workouts.spec.ts");
    expect(src).toMatch(/1968-S2 /);
    expect(unpressed(src, '"FTP" }).fill("200")')).toEqual([]);
  });
});
