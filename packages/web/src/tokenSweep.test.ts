// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dir = new URL("./", import.meta.url);
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "");
const read = (f: string): string => readFileSync(new URL(f, dir), "utf8");
const stylesheets = readdirSync(dir).filter((f) => f.endsWith(".css"));
const screens = stylesheets.filter((f) => f !== "tokens.css");
const sources = readdirSync(dir).filter(
  (f) =>
    /\.(ts|tsx|css)$/.test(f) &&
    !f.endsWith(".test.ts") &&
    !f.endsWith(".test.tsx"),
);

/** Declarations as [selector, property, value]. At-rules are flattened; keyframe steps are skipped. */
function declarations(css: string): [string, string, string][] {
  const out: [string, string, string][] = [];
  for (const m of strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1]!.trim();
    if (/^(from|to|\d+%)$/.test(selector)) continue;
    for (const d of m[2]!.split(";")) {
      const i = d.indexOf(":");
      if (i > 0)
        out.push([selector, d.slice(0, i).trim(), d.slice(i + 1).trim()]);
    }
  }
  return out;
}

/**
 * Documented exceptions to "no hard-coded sizes": fluid or one-off sizes that are not part of the type or spacing scale.
 * The Ride readout is sized by the viewport so a distant screen can read it.
 */
const EXCEPTIONS = new Set([".ride-dial-text b|font-size"]);

const SCALE_PROPERTIES =
  /^(font-size|padding|margin|gap|row-gap|column-gap|(padding|margin)-(top|right|bottom|left|inline|block)|border-radius)$/;
const LITERAL_SIZE =
  /(?<![\w-])-?(?:\d*\.)?[1-9]\d*(?:px|rem|em)\b|(?<![\w-])-?0?\.\d+(?:px|rem|em)\b/;
const withoutFallbacks = (v: string): string => v.replace(/var\([^)]*\)/g, "");

describe("token sweep", () => {
  it("leaves no hard-coded font size, spacing, radius or duration outside the token stylesheet", () => {
    const offenders: string[] = [];
    for (const file of screens) {
      for (const [selector, prop, value] of declarations(read(file))) {
        if (EXCEPTIONS.has(`${selector}|${prop}`)) continue;
        const v = withoutFallbacks(value);
        const hardSize =
          SCALE_PROPERTIES.test(prop) &&
          prop !== "font-size" &&
          LITERAL_SIZE.test(v) &&
          !/%/.test(v);
        const hardFont = prop === "font-size" && /\d+(?:px|rem|em)/.test(v);
        const hardTime =
          /(?<![\w-])\d*\.?\d+m?s\b/.test(v) &&
          /^(animation|transition)/.test(prop);
        if (hardSize || hardFont || hardTime)
          offenders.push(`${file}: ${selector} { ${prop}: ${value} }`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("uses a motion token for every animation and transition duration", () => {
    for (const file of screens) {
      for (const [selector, prop, value] of declarations(read(file))) {
        if (
          !/^(animation|transition)(-duration)?$/.test(prop) ||
          value.startsWith("none")
        )
          continue;
        expect(value, `${file}: ${selector}`).toContain("var(--motion-");
      }
    }
  });

  it("has one success colour token and no OK token", () => {
    const tokens = read("tokens.css");
    expect(tokens).toContain("--color-success:");
    expect(tokens).not.toContain("--color-ok");
    for (const f of sources) expect(read(f), f).not.toContain("color-ok");
  });

  it("has no token that nothing uses", () => {
    const defined = [
      ...new Set(
        [...read("tokens.css").matchAll(/^\s*(--[a-z0-9-]+):/gm)].map(
          (m) => m[1]!,
        ),
      ),
    ];
    const others = sources
      .filter((f) => f !== "tokens.css")
      .map(read)
      .join("\n");
    const tokens = strip(read("tokens.css"));
    const unused = defined.filter(
      (name) => !others.includes(name) && !tokens.includes(`var(${name}`),
    );
    expect(unused).toEqual([]);
  });

  it("defines the card recipe once", () => {
    const recipe = /box-shadow:\s*var\(--shadow-card\)/;
    const holders = stylesheets.filter((f) => recipe.test(strip(read(f))));
    expect(holders).toEqual(["tokens.css"]);
    const count = (
      strip(read("tokens.css")).match(/box-shadow:\s*var\(--shadow-card\)/g) ??
      []
    ).length;
    expect(count).toBe(1);
    const recipeSelectors =
      declarations(read("tokens.css")).find(
        ([, p, v]) => p === "box-shadow" && v === "var(--shadow-card)",
      )?.[0] ?? "";
    for (const piece of [
      ".card",
      ".ride-pill",
      ".ride-card",
      ".ride-notice",
      ".lap-table",
    ])
      expect(recipeSelectors).toContain(piece);
  });

  it("keeps only motion in the motion stylesheet", () => {
    const allowed =
      /^(animation|transition|scroll-behavior|opacity|transform|box-shadow)$/;
    const stray = declarations(read("motion.css")).filter(
      ([, prop]) => !allowed.test(prop),
    );
    expect(stray).toEqual([]);
  });
});
