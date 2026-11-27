export function configProjects(configSource) {
  const block = configSource.match(/projects:\s*\[([\s\S]*?)\n {2}\],/);
  if (!block) return [];
  return Array.from(block[1].matchAll(/\bname:\s*"([^"]+)"/g), (m) => m[1]);
}

export function platformProblems(ledgerText, projects) {
  let ledger;
  try {
    ledger = JSON.parse(ledgerText);
  } catch {
    return [];
  }
  const entry = Array.isArray(ledger)
    ? ledger.find((e) => e?.check === "platforms")
    : undefined;
  if (!entry) return [];
  const supported = Array.isArray(entry.supported) ? entry.supported : [];
  const unsupported = Array.isArray(entry.unsupported) ? entry.unsupported : [];
  const problems = [];
  for (const s of supported) {
    if (!projects.includes(s?.project)) {
      problems.push(
        `platform "${s?.platform}" is supported but has no end-to-end project "${s?.project}" in playwright.config.ts.`,
      );
    }
  }
  const listed = new Set(supported.map((s) => s?.project));
  for (const name of projects) {
    if (!listed.has(name)) {
      problems.push(
        `end-to-end project "${name}" is for a platform not on the ledger's supported list.`,
      );
    }
  }
  for (const u of unsupported) {
    if (!u?.reason) {
      problems.push(`unsupported platform "${u?.platform}" states no reason.`);
    }
  }
  return problems;
}
