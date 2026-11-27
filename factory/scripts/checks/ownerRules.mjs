import { factoryRel } from "../packageRoot.mjs";
export const FACTORY_RULES = factoryRel("OWNER_RULES.md");
export const FACTORY_LEDGER = factoryRel("scripts/checks/guardrails.json");
export const PROJECT_LEDGER = "scripts/checks/guardrails.json";

export function ruleBullets(markdown) {
  const lines = markdown.split("\n");
  const start = lines.indexOf("## Owner rules");
  const body = start === -1 ? lines : lines.slice(start + 1);
  const end = body.findIndex((l) => l.startsWith("## "));
  return (end === -1 ? body : body.slice(0, end)).filter((l) =>
    l.startsWith("- **"),
  );
}

function parse(text) {
  try {
    const list = JSON.parse(text);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function ruleLinks(bullet, ledger, checks) {
  const named = ledger.some((e) => e.name && bullet.includes(e.name));
  const checked = checks.some((c) => bullet.includes(`\`${c}\``));
  return named || checked;
}

export function ownerRuleProblems({
  factoryRules,
  projectInstructions,
  factoryLedger,
  projectLedger,
  factoryCheckNames,
  projectCheckNames,
  knownChecks,
}) {
  const problems = [];
  const fLedger = parse(factoryLedger);
  const pLedger = parse(projectLedger);
  const all = [...fLedger, ...pLedger];
  const factoryBullets = ruleBullets(factoryRules);
  const projectBullets = ruleBullets(projectInstructions);

  if (!projectInstructions.includes(FACTORY_RULES)) {
    problems.push(
      `CLAUDE.md does not refer to the factory's rules in ${FACTORY_RULES}.`,
    );
  }
  for (const bullet of factoryBullets) {
    if (projectBullets.includes(bullet)) {
      problems.push(
        `owner rule written in both ${FACTORY_RULES} and CLAUDE.md: ${bullet.slice(0, 60)}`,
      );
    }
  }
  for (const [where, bullets] of [
    [FACTORY_RULES, factoryBullets],
    ["CLAUDE.md", projectBullets],
  ]) {
    for (const bullet of bullets) {
      if (!ruleLinks(bullet, all, knownChecks)) {
        problems.push(
          `owner rule in ${where} links to no check or ledger entry: ${bullet.slice(0, 60)}`,
        );
      }
    }
  }

  const factoryNames = new Set(fLedger.map((e) => e.name));
  for (const e of pLedger) {
    if (factoryNames.has(e.name)) {
      problems.push(`rule "${e.name}" is in both ledgers.`);
    }
  }
  for (const e of fLedger.filter((x) => x.kind === "prose")) {
    if (!factoryRules.includes(e.name)) {
      problems.push(
        `factory ledger rule "${e.name}" is missing from ${FACTORY_RULES}.`,
      );
    }
  }
  for (const e of pLedger.filter((x) => x.kind === "prose")) {
    if (!projectInstructions.includes(e.name)) {
      problems.push(
        `project ledger rule "${e.name}" is missing from CLAUDE.md.`,
      );
    }
  }
  for (const name of factoryCheckNames) {
    if (!fLedger.some((e) => e.check === name)) {
      problems.push(`factory check "${name}" is not in ${FACTORY_LEDGER}.`);
    }
  }
  for (const name of projectCheckNames) {
    if (!pLedger.some((e) => e.check === name)) {
      problems.push(`project check "${name}" is not in ${PROJECT_LEDGER}.`);
    }
  }
  for (const e of pLedger.filter((x) => x.check)) {
    if (factoryCheckNames.includes(e.check)) {
      problems.push(
        `project ledger rule "${e.name}" names factory check "${e.check}".`,
      );
    }
  }
  return problems;
}
