import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

type Rules = {
  ellipsisProblems: (f: string[][]) => string[];
  motionProblems: (f: string[][]) => string[];
};
const dir = new URL(".", import.meta.url);
const rulesUrl = new URL("../../../scripts/checks/uiRules.mjs", import.meta.url)
  .href;
const rules: Rules | undefined = await import(rulesUrl).catch(() => undefined);
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const read = (f: string) => readFileSync(new URL(f, dir), "utf8");
const sheets = readdirSync(dir).filter((f) => f.endsWith(".css"));

it("1083-S1 focus styles use :focus-visible and never :focus alone", () => {
  const css = strip(read("focus.css"));
  expect(css).toMatch(
    /:focus-visible\s*\{[^}]*outline:\s*4px solid var\(--color-accent\)/,
  );
  expect(css).toContain("button:focus-visible");
  expect(read("main.tsx")).toContain('import "./focus.css"');
  for (const f of sheets) {
    expect(strip(read(f)).replace(/:focus-visible/g, ""), f).not.toMatch(
      /:focus\b/,
    );
  }
});

it("1083-S2 the first Tab stop is a Skip to content link that targets the main content", () => {
  const html = readFileSync(new URL("../index.html", dir), "utf8");
  expect(html).toMatch(/<div id="root">/);
  const link = /<a [^>]*href="#main"[^>]*>\s*Skip to content\s*<\/a>/.exec(
    html,
  );
  expect(link).not.toBeNull();
  expect(html.indexOf(link?.[0] ?? "~")).toBeLessThan(
    html.indexOf('<div id="root">'),
  );
  for (const f of [
    "App.tsx",
    "Catalogue.tsx",
    "CrashScreen.tsx",
    "RemotePage.tsx",
  ]) {
    expect(read(f), f).toMatch(/<main[^>]*id="main"[^>]*tabIndex=\{-1\}/);
  }
});

it("1083-S3 live numbers and number columns use tabular numerals, also in controls", () => {
  const css = strip(read("tokens.css"));
  expect(css).toMatch(
    /(button|output|table|td)[^{]*\{[^}]*font-variant-numeric:\s*tabular-nums/,
  );
});

it("1083-S4 the ellipsis check names the file and line of a three-dot label and passes on main", () => {
  const found = rules?.ellipsisProblems([
    [
      "packages/web/src/X.tsx",
      `const a = 1;\nconst b = <button>Save...</button>;`,
    ],
  ]);
  expect(found?.[0]).toContain("packages/web/src/X.tsx:2");
  const main = readdirSync(dir)
    .filter((f) => /\.tsx$/.test(f) && !f.includes(".test."))
    .map((f) => [`packages/web/src/${f}`, read(f)]);
  expect(rules?.ellipsisProblems(main)).toEqual([]);
  expect(
    rules?.ellipsisProblems([["a.tsx", `f({ ...rest }, [...xs]);`]]),
  ).toEqual([]);
});

it("1083-S5 the motion check fails on transition: all and on animation without a reduced-motion rule", () => {
  const css = sheets.map((f) => [`packages/web/src/${f}`, read(f)]);
  expect(rules?.motionProblems(css)).toEqual([]);
  expect(
    rules?.motionProblems([["a.css", ".a { transition: all 1s; }"]])[0],
  ).toContain("a.css:1");
  expect(
    rules?.motionProblems([["a.css", ".a { animation: x 1s; }"]]).length,
  ).toBeGreaterThan(0);
  expect(
    rules?.motionProblems([
      [
        "a.css",
        ".a { animation: x 1s; }\n@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }",
      ],
    ]),
  ).toEqual([]);
});
