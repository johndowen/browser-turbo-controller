export const REGISTRY = "https://npm.pkg.github.com";
export const BREAKING_LABEL = "breaking";
export const PROJECT_CHANGE_LABEL = "needs-project-change";
export const RELEASE_BRANCH_PREFIX = "release/";

const parse = (version) => {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!m) throw new Error(`version ${version} is not major.minor.patch`);
  return m.slice(1).map(Number);
};

const has = (ticket, label) => (ticket.labels ?? []).includes(label);

export function bumpFor(tickets) {
  if (tickets.length === 0) throw new Error("no merged tickets to release");
  if (tickets.some((t) => has(t, BREAKING_LABEL))) return "major";
  if (tickets.some((t) => has(t, "enhancement"))) return "minor";
  return "patch";
}

export function nextVersion(current, tickets) {
  const [major, minor, patch] = parse(current);
  const bump = bumpFor(tickets);
  if (bump === "major") return `${major + 1}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

export function needsProjectChange(tickets) {
  return tickets.some(
    (t) => has(t, BREAKING_LABEL) || has(t, PROJECT_CHANGE_LABEL),
  );
}

const markFor = (ticket) => {
  if (has(ticket, BREAKING_LABEL)) return " (breaking)";
  if (has(ticket, PROJECT_CHANGE_LABEL)) return " (needs a project change)";
  return "";
};

export function releaseNotes(version, tickets) {
  const verdict = needsProjectChange(tickets)
    ? "Needs a project change: read the tickets marked below before taking this release."
    : "Safe to take: no project change is needed.";
  const lines = tickets.map((t) => `- #${t.number} ${t.title}${markFor(t)}`);
  return [`## ${version}`, "", verdict, "", ...lines, ""].join("\n");
}

export function releasePullRequest(current, tickets) {
  const version = nextVersion(current, tickets);
  return {
    version,
    bump: bumpFor(tickets),
    branch: `${RELEASE_BRANCH_PREFIX}v${version}`,
    title: `Release v${version}`,
    body: releaseNotes(version, tickets),
  };
}

const FORBIDDEN_IN_METADATA = [
  /\bRider\b/i,
  /\bsecret\b/i,
  /\btoken\b/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
];

export function privateMetadataProblems(pullRequest) {
  const text = `${pullRequest.title}\n${pullRequest.body}`;
  return FORBIDDEN_IN_METADATA.filter((re) => re.test(text)).map(
    (re) => `release text matches ${re}`,
  );
}

export function manifestProblems(manifest, owner) {
  const problems = [];
  const registry = manifest.publishConfig?.registry;
  if (registry !== REGISTRY)
    problems.push(`publishConfig.registry must be ${REGISTRY}`);
  if (manifest.publishConfig?.access !== "restricted")
    problems.push("publishConfig.access must be restricted");
  if (owner !== owner.toLowerCase())
    problems.push("the owner login must be lowercase");
  if (!manifest.name?.startsWith(`@${owner}/`))
    problems.push(`package scope must be @${owner}`);
  return problems;
}

export function publishDecision({
  event,
  ref,
  defaultBranch,
  mergedBranch,
  merged,
  dryRun = false,
  repositoryPrivate,
}) {
  const skip = (reason) => ({ publish: false, tag: false, reason });
  if (event !== "pull_request" || !merged)
    return skip("only a merged release pull request publishes");
  if (!mergedBranch?.startsWith(RELEASE_BRANCH_PREFIX))
    return skip("the merged pull request is not a release");
  if (ref !== `refs/heads/${defaultBranch}`)
    return skip("publishing runs only from the default branch");
  if (repositoryPrivate !== true)
    return skip("the repository is not private: nothing is published");
  if (dryRun) return skip("a dry run publishes nothing");
  return { publish: true, tag: true, reason: "release pull request merged" };
}
