const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;

export function securityOwnerProblem(text) {
  let settings;
  try {
    settings = JSON.parse(text);
  } catch {
    return 'factory.settings.json is not valid JSON. It must hold {"securityOwner": "<github login>"}.';
  }
  const owner = settings?.securityOwner;
  if (typeof owner !== "string" || owner.trim() === "") {
    return "factory.settings.json has no securityOwner. Set it to the GitHub login of the one person who owns security tickets (ADR 0016).";
  }
  if (!LOGIN.test(owner)) {
    return `factory.settings.json securityOwner "${owner}" is not a GitHub login.`;
  }
  return null;
}

export function readSecurityOwner(text) {
  const problem = securityOwnerProblem(text);
  if (problem) throw new Error(problem);
  return JSON.parse(text).securityOwner;
}
