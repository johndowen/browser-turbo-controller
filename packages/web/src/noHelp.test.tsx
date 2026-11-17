import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Help is removed", () => {
  it("no screen source renders a Help control or a dismissible hint", () => {
    const dir = new URL("./", import.meta.url);
    const files = readdirSync(dir).filter(
      (f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"),
    );
    for (const f of files) {
      const src = readFileSync(new URL(f, dir), "utf8");
      expect(src, f).not.toMatch(/Got it|aria-label=\{?[`"]Help|HelpScreen/);
      expect(src, f).not.toMatch(/>\s*Help\s*</);
    }
  });
});
