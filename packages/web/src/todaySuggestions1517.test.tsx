import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const rule = (selector: string): string => {
  const css = readFileSync(new URL("./calendar.css", import.meta.url), "utf8");
  const start = css.indexOf(`${selector} {`);
  return start < 0 ? "" : css.slice(start, css.indexOf("}", start));
};

describe("1517 suggestion row layout", () => {
  it("1517-S1 the suggestions list is one scrolling row of columns", () => {
    const r = rule(".today-suggestions ul");
    expect(r).toContain("grid-auto-flow: column");
    expect(r).toContain("grid-auto-columns: minmax(14rem, 1fr)");
    expect(r).toContain("overflow-x: auto");
    expect(r).toContain("padding: var(--space-2)");
  });
  it("1517-S2 every suggestion card is as tall as the tallest", () => {
    expect(rule(".today-suggestions button")).toContain("height: 100%");
  });
});
