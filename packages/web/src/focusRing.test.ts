import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dir = new URL(".", import.meta.url);
const sheets = readdirSync(dir).filter((f) => f.endsWith(".css"));
const css = (f: string) =>
  readFileSync(new URL(f, dir), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

describe("every control shows the same focus ring", () => {
  it("focus.css gives every focused element a thick accent outline, and main.tsx loads it", () => {
    expect(css("focus.css")).toMatch(
      /(^|\n):focus-visible\s*\{[^}]*outline:\s*4px solid var\(--color-accent\)/,
    );
    expect(readFileSync(new URL("main.tsx", dir), "utf8")).toContain(
      'import "./focus.css"',
    );
  });

  it("button, link, summary, radio and checkbox also get the halo", () => {
    const source = css("focus.css");
    for (const sel of [
      "button:focus-visible",
      "a:focus-visible",
      "summary:focus-visible",
      'input[type="radio"]:focus-visible',
      'input[type="checkbox"]:focus-visible',
    ]) {
      expect(source).toContain(sel);
    }
  });

  const others = sheets.filter((f) => f !== "focus.css");
  it.each(others)("%s does not weaken or replace the ring", (file) => {
    const source = css(file);
    expect(source).not.toMatch(/:focus/);
    expect(source).not.toMatch(/outline:\s*(none|0)\b/);
    expect(source).not.toMatch(/outline(-width)?:\s*[0-3](px)?\b/);
  });
});
