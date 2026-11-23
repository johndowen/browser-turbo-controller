const PUSH = /\bgit push\b|["']push["']|\bpush\s+origin\b/;
const OWN_BRANCH = /HEAD:refs\/heads\/(?:\$branch|"\$branch"|\$\{branch\})/;
const FORCE = /--force|--all\b|--mirror|--delete|\s-f\s/;

export function pushProblems(path, src) {
  const problems = [];
  src.split("\n").forEach((line, index) => {
    if (!PUSH.test(line)) return;
    const where = `${path}:${index + 1}`;
    if (FORCE.test(line)) {
      problems.push(
        `${where}: the factory may push only its own feature branch, never with force, all, mirror or delete.`,
      );
    } else if (!OWN_BRANCH.test(line)) {
      problems.push(
        `${where}: the factory may push only HEAD:refs/heads/$branch, never main or release.`,
      );
    }
  });
  if (/ship\.mjs$/.test(path) && !/release/.test(src)) {
    problems.push(
      `${path}: must refuse to push the branches main and release.`,
    );
  }
  return problems;
}
