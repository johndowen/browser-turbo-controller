const kinds = [
  ["files", "unused file"],
  ["exports", "unused export"],
  ["types", "unused type export"],
  ["dependencies", "unused dependency"],
  ["devDependencies", "unused dev dependency"],
];

export function findingsFromKnip(report) {
  const found = [];
  for (const issue of report.issues ?? []) {
    for (const [field, label] of kinds) {
      for (const item of issue[field] ?? []) {
        found.push({ kind: label, file: issue.file, name: item.name });
      }
    }
  }
  return found.sort((a, b) => findingTitle(a).localeCompare(findingTitle(b)));
}

function occurrences(source, name) {
  return source.split(new RegExp(`\\b${name}\\b`)).length - 1;
}

export function findingFix(finding, source) {
  if (finding.kind === "unused file") return "remove the file";
  if (!finding.name || source === undefined) return "remove it";
  return occurrences(source, finding.name) > 1
    ? "remove the export"
    : "remove it";
}

export function findingLines(findings, readSource) {
  return findings.map((finding) => {
    const source =
      finding.kind === "unused file" ? undefined : readSource(finding.file);
    return `${findingTitle(finding)}. Fix: ${findingFix(finding, source)}.`;
  });
}

const titlePrefix = "Dead code: ";

function findingDescription({ kind, file, name }) {
  return kind === "unused file"
    ? `${kind} ${file}`
    : `${kind} ${name} in ${file}`;
}

export function findingTitle(finding) {
  return `${titlePrefix}${findingDescription(finding)}`;
}

export function deadCodeGroupBody(findings) {
  return [
    "## What to build",
    "",
    "The scheduled dead-code run found these, which the pull request check could not catch:",
    "",
    ...findings.map((finding) => `- ${findingDescription(finding)}`),
    "",
    "Remove each one, or, if it is intentionally public or an entry point, declare it once in `knip.json` so it is no longer reported.",
    "",
    "## Acceptance criteria",
    "",
    "- [ ] `pnpm dead-code` reports no findings.",
    "- [ ] `pnpm check` passes.",
    "",
    "## Blocked by",
    "",
    "None (can start immediately)",
  ].join("\n");
}

export function newFindings(findings, openTitles) {
  const open = new Set(openTitles);
  return findings.filter((finding) => !open.has(findingTitle(finding)));
}
