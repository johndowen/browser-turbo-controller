import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const AUTHOR_NAME_VAR = "RELEASE_AUTHOR_NAME";
export const AUTHOR_EMAIL_VAR = "RELEASE_AUTHOR_EMAIL";
const COMMITTER = {
  name: "github-actions[bot]",
  email: "41898282+github-actions[bot]@users.noreply.github.com",
};

const cleanEnv = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );

const git = (cwd, args, env) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: { ...cleanEnv(), ...env },
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

const tryGit = (cwd, args) => {
  try {
    git(cwd, args);
    return true;
  } catch {
    return false;
  }
};

export function releaseCommit({ cwd, sha, env, remote = "origin" }) {
  const missing = [AUTHOR_NAME_VAR, AUTHOR_EMAIL_VAR].filter(
    (name) => !env[name]?.trim(),
  );
  if (missing.length > 0) {
    throw new Error(
      `Release stopped: set the repository variable ${missing.join(" and ")}. Nothing was deployed.`,
    );
  }
  const hasRelease = tryGit(cwd, [
    "ls-remote",
    "--exit-code",
    "--heads",
    remote,
    "release",
  ]);
  let tip = null;
  if (hasRelease) {
    git(cwd, ["fetch", remote, "release"]);
    tip = git(cwd, ["rev-parse", "FETCH_HEAD"]);
    if (tryGit(cwd, ["merge-base", "--is-ancestor", sha, tip])) {
      return { released: false, commit: tip };
    }
  }
  const tree = git(cwd, ["rev-parse", `${sha}^{tree}`]);
  const parents = (tip ? [tip, sha] : [sha]).flatMap((p) => ["-p", p]);
  const commit = git(
    cwd,
    [
      "commit-tree",
      tree,
      ...parents,
      "-m",
      `Release ${sha}\n\nMade by the Release workflow from main commit ${sha}.`,
    ],
    {
      GIT_AUTHOR_NAME: env[AUTHOR_NAME_VAR].trim(),
      GIT_AUTHOR_EMAIL: env[AUTHOR_EMAIL_VAR].trim(),
      GIT_COMMITTER_NAME: COMMITTER.name,
      GIT_COMMITTER_EMAIL: COMMITTER.email,
    },
  );
  git(cwd, ["push", remote, `${commit}:refs/heads/release`]);
  return { released: true, commit };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const result = releaseCommit({
      cwd: process.cwd(),
      sha: process.env.GITHUB_SHA,
      env: process.env,
    });
    console.log(
      result.released
        ? `release advanced to ${result.commit}`
        : `release already contains ${process.env.GITHUB_SHA}`,
    );
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(
        process.env.GITHUB_OUTPUT,
        `released=${result.released}\n`,
      );
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
