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

const titlePrefix = "Dead code: ";

function findingDescription({ kind, file, name }) {
  return kind === "unused file"
    ? `${kind} ${file}`
    : `${kind} ${name} in ${file}`;
}

export function findingTitle(finding) {
  return `${titlePrefix}${findingDescription(finding)}`;
}

export function findingBody(finding) {
  return [
    "## What to build",
    "",
    `The scheduled dead-code run found an ${findingDescription(finding)}.`,
    "Remove it, or, if it is intentionally public or an entry point, declare it once in `knip.json` so it is no longer reported.",
    "",
    "## Acceptance criteria",
    "",
    "- [ ] `pnpm dead-code` no longer reports this finding.",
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
