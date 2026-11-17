const CREATE = /issue["',\s]+create/;

function spans(line) {
  const found = [];
  const pattern = /issue (?:create|edit)\b[^`]*/g;
  for (const m of line.matchAll(pattern)) found.push(m[0]);
  return found;
}

export function readyAssigneeProblems(path, src) {
  const problems = [];
  if (/\.(?:md|ya?ml)$/.test(path)) {
    src.split("\n").forEach((line, index) => {
      for (const span of spans(line)) {
        const labelsReady = /--(?:add-)?label ready-for-agent/.test(span);
        const creates = /^issue create/.test(span);
        if ((creates || labelsReady) && !/--(?:add-)?assignee/.test(span)) {
          problems.push(
            `${path}:${index + 1}: a ticket the factory files or labels ready-for-agent must be assigned to its own developer: add --assignee @me.`,
          );
        }
      }
    });
  } else if (/\.(?:mjs|ts)$/.test(path) && CREATE.test(src)) {
    if (!src.includes('"--assignee"')) {
      problems.push(
        `${path}: files a ticket without "--assignee"; every ticket a factory files is assigned to its own developer.`,
      );
    }
  }
  return problems;
}

export function newAdrProblems(names, baselineText) {
  const known = new Set(
    baselineText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean),
  );
  return names
    .filter((n) => /^\d+-.*\.md$/.test(n) && !known.has(n))
    .map(
      (n) =>
        `docs/adr/${n}: new ADRs are not allowed. Put the decision in the ticket, the glossary or a check.`,
    );
}

export function proseRuleProblems(ledgerText, claudeMd) {
  let ledger;
  try {
    ledger = JSON.parse(ledgerText);
  } catch {
    return [];
  }
  if (!Array.isArray(ledger)) return [];
  return ledger
    .filter((e) => e?.kind === "prose" && e.name)
    .filter((e) => !claudeMd.includes(e.name))
    .map(
      (e) =>
        `guardrail ${e.name}: prose rule is missing from CLAUDE.md, which every agent loads.`,
    );
}
