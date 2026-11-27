export function ownerLoginProblems(owner, files) {
  if (typeof owner !== "string" || owner.trim() === "") return [];
  const escaped = owner.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const login = new RegExp(`(?<![A-Za-z0-9-])${escaped}(?![A-Za-z0-9-])`, "i");
  const problems = [];
  for (const [path, text] of files) {
    const lines = text.split("\n");
    const at = lines.findIndex((l) => login.test(l));
    if (at >= 0) {
      problems.push(
        `${path}:${at + 1}: a factory file names the project's securityOwner login. The login comes only from the project config (factory.settings.json); use a neutral placeholder.`,
      );
    }
  }
  return problems;
}
