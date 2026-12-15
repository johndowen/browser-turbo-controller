export function keptWrapperProblems(files) {
  return files
    .filter((f) => /kept\d*\.test\.mjs$/i.test(f))
    .map(
      (f) =>
        `${f} is a kept wrapper; the suites run each test once, so delete it`,
    );
}

export function literalTestPathProblems(packageJsonText) {
  const script = JSON.parse(packageJsonText).scripts["test:factory"];
  return script
    .split(/\s+/)
    .map((w) => w.replace(/^["']|["']$/g, ""))
    .filter((w) => /\.test\.m?[jt]s$/.test(w) && !w.includes("*"))
    .map((w) => `package.json test:factory names ${w} by path; use a glob`);
}
