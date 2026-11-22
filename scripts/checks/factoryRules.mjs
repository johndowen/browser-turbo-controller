const CREATE = /issue["',\s]+create/;

function spans(line) {
  return Array.from(
    line.matchAll(/issue (?:create|edit)\b[^`]*/g),
    (m) => m[0],
  );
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

export function adrFolderProblems(paths) {
  return paths
    .filter((p) => /^docs\/adr(?:\/|$)/.test(p))
    .map(
      (p) =>
        `${p}: the ADR folder is gone and must not return. Put the rule in a check, the ledger, the glossary or the ticket.`,
    );
}

export function adrMentionProblems(file, text) {
  const problems = [];
  text.split("\n").forEach((line, index) => {
    if (/\bADRs? ?\d{2,4}\b|docs\/adr\b|\badr\/\d{4}/.test(line)) {
      problems.push(
        `${file}:${index + 1}: points at an ADR; ADRs are not kept. State the rule or name its check instead.`,
      );
    }
  });
  return problems;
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
