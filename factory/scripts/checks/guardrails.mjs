export const knownChecks = [
  "glossary-terms",
  "spacing-tokens",
  "security-owner",
  "comments",
  "doc-references",
  "core-headless",
  "core-imports",
  "device-ports",
  "unsafe-typing",
  "guardrail-ledger",
  "lint",
  "playwright-version",
  "typecheck",
  "unit-tests",
  "layout-sweep",
  "secret-scan",
  "pr-body",
  "no-adr-folder",
  "adr-mentions",
  "ready-assignee",
  "platforms",
  "secret-rules",
  "dead-code",
  "factory-push",
  "owner-notify",
  "gate-facts",
  "outcome-facts",
  "storage-inventory",
  "factory-manifest",
  "factory-boundary",
  "factory-call-paths",
  "factory-required-checks",
  "factory-no-owner-login",
  "factory-no-literal-paths",
  "factory-rehearsal",
];

function entryProblems(entry, label, checks) {
  const problems = [];
  if (!entry?.name) problems.push(`${label}: has no name.`);
  if (!entry?.incident) {
    problems.push(`${label}: names no incident or ticket that caused it.`);
  }
  if (entry?.kind === "mechanical") {
    if (!entry.check) {
      problems.push(`${label}: is mechanical but names no check.`);
    } else if (!checks.includes(entry.check)) {
      problems.push(
        `${label}: names check "${entry.check}", which does not exist.`,
      );
    }
  } else if (entry?.kind === "prose") {
    if (!entry.reason) {
      problems.push(
        `${label}: is prose but gives no reason it cannot be automated.`,
      );
    }
  } else {
    problems.push(`${label}: kind must be "mechanical" or "prose".`);
  }
  return problems;
}

export function guardrailProblems(ledgerText, checks) {
  let ledger;
  try {
    ledger = JSON.parse(ledgerText);
  } catch {
    return ["guardrails.json is not valid JSON."];
  }
  if (!Array.isArray(ledger)) return ["guardrails.json must be a list."];
  const problems = ledger.flatMap((entry, i) =>
    entryProblems(entry, `guardrail ${entry?.name || `#${i + 1}`}`, checks),
  );
  const recorded = new Set(
    ledger.filter((entry) => entry?.kind === "mechanical").map((e) => e.check),
  );
  for (const check of checks) {
    if (!recorded.has(check)) {
      problems.push(`check "${check}" is missing from the guardrail ledger.`);
    }
  }
  return problems;
}
