const lineOf = (text, index) => text.slice(0, index).split("\n").length;

export function ellipsisProblems(files) {
  const problems = [];
  for (const [path, source] of files) {
    source.split("\n").forEach((line, i) => {
      const t = line.trim();
      if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) return;
      if (/(?<!\.)\.\.\.(?![\w[({.])/.test(line.replace(/\/\/.*$/, ""))) {
        problems.push(
          `${path}:${i + 1}: three dots "..." in text; write the single character "…" instead`,
        );
      }
    });
  }
  return problems;
}

const stripComments = (s) =>
  s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
const REDUCED =
  /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?\})\s*\}/g;

export function motionProblems(files) {
  const problems = [];
  let animates = false;
  let guarded = false;
  for (const [path, raw] of files) {
    const css = stripComments(raw);
    for (const m of css.matchAll(REDUCED)) {
      const b = m[1];
      if (
        /\*\s*,\s*\*::before\s*,\s*\*::after/.test(b) &&
        /animation:\s*none\s*!important/.test(b) &&
        /transition:\s*none\s*!important/.test(b)
      )
        guarded = true;
    }
    const outside = css.replace(REDUCED, (m) => m.replace(/[^\n]/g, " "));
    for (const m of outside.matchAll(/transition(?:-property)?:[^;}]*\ball\b/g))
      problems.push(
        `${path}:${lineOf(css, m.index)}: "transition: all" lists no property; name the properties`,
      );
    if (/(^|[\s{;])(animation|transition)(-name)?\s*:/.test(outside))
      animates = true;
  }
  if (animates && !guarded)
    problems.push(
      "an animation or transition has no prefers-reduced-motion rule turning animation and transition off",
    );
  return problems;
}
