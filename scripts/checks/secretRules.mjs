const secretName =
  /^(?!VITE_)[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*?(?:_SECRET|_KEYS?|_TOKEN|_PASSWORD|_SECRET_KEY|DATABASE_URL)$/;

export function readmeSecretSettings(readme) {
  const names = new Set();
  for (const m of readme.matchAll(/`([A-Z][A-Z0-9_]*)`/g)) {
    if (secretName.test(m[1]) || m[1] === "DATABASE_URL") names.add(m[1]);
  }
  return [...names].sort();
}

export function ruleRegexes(toml) {
  return toml
    .split(/^\[\[rules\]\]/m)
    .slice(1)
    .map((block) => block.match(/^regex\s*=\s*'''([\s\S]*?)'''/m)?.[1] ?? "");
}

export function secretRuleProblems(readme, toml, ledgerText) {
  const regexes = ruleRegexes(toml);
  const problems = readmeSecretSettings(readme)
    .filter((name) => !regexes.some((r) => r.includes(name)))
    .map(
      (name) =>
        `README setting ${name} holds a secret but has no rule in .gitleaks.toml.`,
    );
  let ledger;
  try {
    ledger = JSON.parse(ledgerText);
  } catch {
    return problems;
  }
  const entry = Array.isArray(ledger)
    ? ledger.find((e) => e?.check === "secret-rules")
    : undefined;
  if (entry && !/Accounts release/.test(entry.incident ?? "")) {
    problems.push(
      "secret-rules ledger entry does not name the Accounts release miss.",
    );
  }
  return problems;
}
