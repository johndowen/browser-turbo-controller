const SERVER_CALL = /(?<![.\w])fetch\w*\s*\(/;

function effectBody(source, start) {
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    if (source[i] === "(") depth++;
    else if (source[i] === ")" && --depth === 0) return source.slice(start, i);
  }
  return source.slice(start);
}

export function effectServerFindings(path, source) {
  const found = [];
  for (const m of source.matchAll(/\buse(?:Layout)?Effect\s*\(/g)) {
    const body = effectBody(source, m.index + m[0].length - 1);
    if (!SERVER_CALL.test(body)) continue;
    found.push({ path, line: source.slice(0, m.index).split("\n").length });
  }
  return found;
}

export function effectServerBaselineText(findings) {
  const counts = new Map();
  for (const f of findings) counts.set(f.path, (counts.get(f.path) ?? 0) + 1);
  return [...counts]
    .map(([p, n]) => `${p} | ${n}`)
    .sort()
    .join("\n");
}

export function effectServerProblems(files, baseline) {
  const allowed = new Map();
  for (const row of baseline.split("\n")) {
    const at = row.lastIndexOf(" | ");
    if (at > 0) allowed.set(row.slice(0, at), Number(row.slice(at + 3)));
  }
  const problems = [];
  for (const [path, source] of files) {
    const found = effectServerFindings(path, source);
    const extra = found.slice(allowed.get(path) ?? 0);
    for (const f of extra)
      problems.push(
        `${f.path}:${f.line} a React effect calls the server; read it through a TanStack query instead. The baseline in scripts/checks/effect-server-baseline.txt can only shrink.`,
      );
  }
  return problems;
}
