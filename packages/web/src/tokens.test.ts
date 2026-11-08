// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");

function themeTokens(theme: "dark" | "light"): Record<string, string> {
  const block = new RegExp(
    `:root\\[data-theme="${theme}"\\][^{]*\\{([^}]*)\\}`,
  ).exec(css);
  if (!block?.[1]) throw new Error(`No ${theme} tokens`);
  return Object.fromEntries(
    [...block[1].matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [
      m[1],
      m[2]!.trim(),
    ]),
  );
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

/** WCAG AA: 4.5 for text, 3 for non-text parts of the interface. */
const PAIRS: readonly (readonly [string, string, number])[] = [
  ["text", "bg", 4.5],
  ["text", "card", 4.5],
  ["muted", "bg", 4.5],
  ["muted", "card", 4.5],
  ["accent", "bg", 4.5],
  ["accent", "card", 4.5],
  ["on-accent", "accent", 4.5],
  ["text", "highlight", 4.5],
  ["accent", "highlight", 4.5],
  ["danger", "bg", 4.5],
  ["danger", "card", 4.5],
  ["success", "bg", 4.5],
  ["success", "card", 4.5],
  ["border", "bg", 3],
  ["border", "card", 3],
  ["accent", "track", 3],
  ["danger", "card", 4.5],
  ["text", "track", 4.5],
  ["muted", "track", 4.5],
  ["success", "card", 4.5],
  ["chart-power", "card", 3],
  ["chart-hr", "card", 3],
  ["chart-target", "card", 3],
  ["chart-fatigue", "card", 3],
  ["chart-fatigue", "bg", 3],
  ["chart-power", "bg", 3],
  ["chart-line", "card", 3],
  ["text", "form-very-fresh", 4.5],
  ["text", "form-fresh", 4.5],
  ["text", "form-grey", 4.5],
  ["text", "form-optimal", 4.5],
  ["text", "form-high-risk", 4.5],
  ["bar", "card", 3],
];

describe.each(["dark", "light"] as const)("%s theme tokens", (theme) => {
  const tokens = themeTokens(theme);
  const colour = (name: string): string => {
    const value = tokens[`color-${name}`];
    if (!value || !/^#[0-9a-f]{6}$/i.test(value))
      throw new Error(`color-${name} is not a #rrggbb colour`);
    return value;
  };

  it.each(PAIRS)("%s on %s meets WCAG AA", (fg, bg, min) => {
    expect(contrast(colour(fg), colour(bg))).toBeGreaterThanOrEqual(min);
  });
});

describe("tokens", () => {
  it("define the same colour names in both themes", () => {
    expect(Object.keys(themeTokens("light")).sort()).toEqual(
      Object.keys(themeTokens("dark")).sort(),
    );
  });
  it("cover spacing, type, radii, motion and the system font stack", () => {
    for (const name of [
      "--space-1",
      "--text-md",
      "--radius-md",
      "--motion-base",
      "--font-body",
    ])
      expect(css).toContain(name);
    expect(css).toContain("tabular-nums");
  });
});
