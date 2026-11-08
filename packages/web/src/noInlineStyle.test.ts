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

describe("run-time style setting only sets custom properties", () => {
  const sources = readdirSync(dir).filter(
    (f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"),
  );
  it.each(sources)("%s", (file) => {
    const source = readFileSync(new URL(file, dir), "utf8");
    expect(source).not.toMatch(
      /\.style\.(?!setProperty\b|removeProperty\b)\w+/,
    );
    expect(source).not.toMatch(/\.style\s*\[/);
    expect(source).not.toMatch(/cssText/);
    expect(source).not.toMatch(/setAttribute\(\s*["']style["']/);
    for (const m of source.matchAll(/\.style\??\.setProperty\(\s*([^,)]*)/g)) {
      expect(m[1]).toMatch(/^["'`]--/);
    }
  });
});
