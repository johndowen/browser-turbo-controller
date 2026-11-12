// Deterministic repo checks run by `pnpm check` (see scripts/checks/run.mjs).
// Each check takes plain data and returns a list of problems, so it can be tested.

/** Terms the glossary says to avoid, from its `_Avoid_:` lines. Notes in brackets are dropped. */
export function avoidTerms(glossary) {
  // A term the glossary defines itself is never one to avoid, even if another entry lists it.
  const defined = new Set(
    [...glossary.matchAll(/^\*\*([^*]+)\*\*:?$/gm)].map((m) =>
      m[1].toLowerCase(),
    ),
  );
  const terms = [];
  for (const line of glossary.split("\n")) {
    const match = line.match(/^_Avoid_:\s*(.*)$/);
    if (!match) continue;
    for (const part of match[1].replace(/\([^)]*\)/g, "").split(",")) {
      const term = part.trim();
      if (term && !defined.has(term.toLowerCase())) terms.push(term);
    }
  }
  return [...new Set(terms)];
}

/** Text a Rider reads in a component: string literals and JSX text, not imports or comments. */
export function uiStrings(source) {
  const strings = [];
  source.split("\n").forEach((raw, index) => {
    const line = raw.trim();
    if (
      /^(import|export \*|export \{).*from /.test(line) ||
      /^(\/\/|\*|\/\*)/.test(line)
    ) {
      return;
    }
    const code = raw.replace(/\/\/.*$/, "");
    for (const m of code.matchAll(/"([^"\\]*)"|`([^`\\]*)`|>([^<>{}]+)</g)) {
      const text = m[1] ?? m[2] ?? m[3];
      if (text && /[A-Za-z]{3}/.test(text))
        strings.push({ line: index + 1, text });
    }
  });
  return strings;
}

/** Problems not already accepted in the baseline (one `key` per line; `#` starts a comment). */
export function newProblems(problems, baseline) {
  const accepted = new Set(
    baseline
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#")),
  );
  return problems.filter((p) => !accepted.has(p.key));
}

/** Glossary terms used where the glossary says to avoid them, in UI text. */
export function glossaryProblems(file, source, terms) {
  const problems = [];
  for (const { line, text } of uiStrings(source)) {
    // Identifiers, paths, CSS classes and the like are not words a Rider reads.
    if (!/\s/.test(text) && !/^[A-Z]/.test(text)) continue;
    for (const term of terms) {
      const pattern = new RegExp(
        `(^|[^A-Za-z.-])${term}(s|es)?($|[^A-Za-z.-])`,
      );
      if (pattern.test(text)) {
        problems.push({
          key: `${file} | ${term} | ${text.trim()}`,
          message: `${file}:${line}: "${term}" is on the glossary's _Avoid_ list: "${text.trim()}"`,
        });
      }
    }
  }
  return problems;
}

const SPACING_PROPERTY =
  /^(padding|margin|gap|row-gap|column-gap|inset|top|right|bottom|left)(-[a-z]+)?$/;

/** Spacing token sizes in px, from `--space-N: Npx` lines. */
export function spacingTokens(tokensCss) {
  return [...tokensCss.matchAll(/--space-\d+:\s*(\d+)px/g)].map((m) =>
    Number(m[1]),
  );
}

/** A raw px length in a spacing property that equals a spacing token. */
export function spacingProblems(file, css, tokenSizes) {
  const problems = [];
  css.split("\n").forEach((line, index) => {
    const m = line.match(/^\s*([a-z-]+):\s*([^;]*);/);
    if (!m || !SPACING_PROPERTY.test(m[1])) return;
    for (const px of m[2].matchAll(/(?<![\w.-])(\d+)px/g)) {
      if (tokenSizes.includes(Number(px[1]))) {
        problems.push(
          `${file}:${index + 1}: ${m[1]} uses ${px[1]}px; use the matching var(--space-N) token`,
        );
      }
    }
  });
  return problems;
}

/** ADR files that share a number. `names` are file names in docs/adr. */
export function adrProblems(names) {
  const byNumber = new Map();
  for (const name of names) {
    const m = name.match(/^(\d+)-.*\.md$/);
    if (!m) continue;
    byNumber.set(m[1], [...(byNumber.get(m[1]) ?? []), name]);
  }
  return [...byNumber]
    .filter(([, files]) => files.length > 1)
    .map(
      ([number, files]) =>
        `docs/adr: number ${number} is used by ${files.join(" and ")}`,
    );
}
