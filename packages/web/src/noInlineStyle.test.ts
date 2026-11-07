import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dir = new URL(".", import.meta.url);
const screens = readdirSync(dir).filter((f) => f.endsWith(".tsx"));

describe("screens use token classes, not inline styles", () => {
  it.each(screens)("%s has no style attribute", (file) => {
    const source = readFileSync(new URL(file, dir), "utf8");
    expect(source).not.toMatch(/\bstyle\s*=\s*\{/);
    expect(source).not.toMatch(/\bstyle\s*=\s*["']/);
  });
});
