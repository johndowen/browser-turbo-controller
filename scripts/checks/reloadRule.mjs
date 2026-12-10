const HEADER =
  /^(\s*)(?:(?:test|it)(?:\.only)?\(\s*(["'`])(.*?)\2|(?:export\s+)?(?:async\s+)?function\s+(\w+)|(?:export\s+)?const\s+(\w+)\s*=\s*(?:async\s*)?\()/;

export function reloadFindings(path, source) {
  const lines = source.split("\n");
  const found = [];
  lines.forEach((line, i) => {
    if (!/\bpage\.reload\(/.test(line)) return;
    const indent = line.match(/^\s*/)[0].length;
    let title = "(top level)";
    for (let j = i - 1; j >= 0; j--) {
      const m = lines[j].match(HEADER);
      if (m && m[1].length < indent) {
        title = m[3] ?? `helper ${m[4] ?? m[5]}`;
        break;
      }
    }
    found.push({ path, title, line: i + 1 });
  });
  return found;
}

const keyOf = (f) => `${f.path} | ${f.title}`;

export function reloadCounts(findings) {
  const counts = new Map();
  for (const f of findings)
    counts.set(keyOf(f), (counts.get(keyOf(f)) ?? 0) + 1);
  return counts;
}

export function reloadBaselineText(findings) {
  return [...reloadCounts(findings)]
    .map(([k, n]) => `${k} | ${n}`)
    .sort()
    .join("\n");
}

export function reloadProblems(files, baseline) {
  const allowed = new Map();
  for (const row of baseline.split("\n")) {
    const at = row.lastIndexOf(" | ");
    if (at > 0) allowed.set(row.slice(0, at), Number(row.slice(at + 3)));
  }
  const seen = new Map();
  const problems = [];
  for (const [path, source] of files) {
    for (const f of reloadFindings(path, source)) {
      if (f.title.includes("after a reload")) continue;
      const key = keyOf(f);
      const n = (seen.get(key) ?? 0) + 1;
      seen.set(key, n);
      if (n > (allowed.get(key) ?? 0))
        problems.push(
          `${f.path}:${f.line} page.reload() in "${f.title}" is not in scripts/checks/reload-baseline.txt; a reload hides a stale answer. Title the test "... after a reload" only when a reload is the point.`,
        );
    }
  }
  return problems;
}
