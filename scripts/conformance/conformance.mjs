import { existsSync, readFileSync } from "node:fs";

export const MATRIX_PATH = "scripts/conformance/matrix.json";

const slug = (title) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function specEntries(spec) {
  const stories = [...spec.matchAll(/^(\d+)\. As /gm)].map(
    (m) => `story-${m[1]}`,
  );
  const section =
    spec.match(/## Implementation Decisions([\s\S]*?)\n## /)?.[1] ?? "";
  const decisions = [...section.matchAll(/^- \*\*([^*]+)\*\*/gm)].map(
    (m) => `decision-${slug(m[1])}`,
  );
  return { stories, decisions };
}

export function matrixProblems({
  spec,
  matrix,
  read = (p) => readFileSync(p, "utf8"),
  exists = existsSync,
  hasFactory = true,
}) {
  const { stories, decisions } = specEntries(spec);
  const wanted = [...stories, ...decisions];
  const problems = [];
  const byId = new Map();
  for (const entry of matrix.entries) {
    if (byId.has(entry.id)) problems.push(`${entry.id}: listed twice`);
    byId.set(entry.id, entry);
  }
  for (const id of wanted)
    if (!byId.has(id)) problems.push(`${id}: in the spec, not in the matrix`);
  for (const id of byId.keys())
    if (!wanted.includes(id))
      problems.push(`${id}: in the matrix, not in the spec`);
  for (const entry of byId.values()) {
    const proofs = ["test", "reason", "gap"].filter((k) => entry[k]);
    if (proofs.length !== 1) {
      problems.push(
        `${entry.id}: needs exactly one of a test, a reason or a named gap`,
      );
      continue;
    }
    if (entry.test) {
      const [file, name] = entry.test.split(" :: ");
      if (!hasFactory && file.startsWith("factory/")) continue;
      if (!name || !exists(file))
        problems.push(`${entry.id}: test file ${file} does not exist`);
      else if (!read(file).includes(name))
        problems.push(`${entry.id}: no test named "${name}" in ${file}`);
    }
  }
  return problems;
}

export function gaps(matrix) {
  return matrix.entries.filter((e) => e.gap).map((e) => `${e.id}: ${e.gap}`);
}

export function conformance(root = ".") {
  const inRoot = (path) => `${root}/${path}`;
  const matrix = JSON.parse(readFileSync(inRoot(MATRIX_PATH), "utf8"));
  return {
    problems: matrixProblems({
      spec: readFileSync(inRoot(matrix.spec), "utf8"),
      matrix,
      read: (path) => readFileSync(inRoot(path), "utf8"),
      exists: (path) => existsSync(inRoot(path)),
    }),
    gaps: gaps(matrix),
  };
}

if (process.argv[1]?.endsWith("conformance.mjs")) {
  const result = conformance();
  for (const g of result.gaps) console.log(`without proof: ${g}`);
  for (const p of result.problems) console.error(p);
  process.exit(result.problems.length ? 1 : 0);
}
