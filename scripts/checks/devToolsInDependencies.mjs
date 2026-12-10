const TOOLS = new Set([
  "@johndowen/software-factory",
  "wrangler",
  "vite",
  "vitest",
  "typescript",
  "@biomejs/biome",
  "@playwright/test",
  "playwright-core",
  "knip",
  "lefthook",
  "tsx",
]);

const isDevTool = (name) => TOOLS.has(name) || name.startsWith("@types/");

export function devToolsInDependenciesProblems(files) {
  const problems = [];
  for (const [path, text] of files) {
    let pkg;
    try {
      pkg = JSON.parse(text);
    } catch {
      continue;
    }
    for (const name of Object.keys(pkg.dependencies ?? {}))
      if (isDevTool(name))
        problems.push(
          `${path}: "${name}" is a dev tool listed under dependencies; move it to devDependencies so it never ships with the app.`,
        );
  }
  return problems;
}
