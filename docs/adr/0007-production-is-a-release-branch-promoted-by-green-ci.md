Amended by ADR 0011 (contributors reach `main` through pull requests) and by the CI-driven deploy below. Production deploys from CI, not from Vercel's Git integration.

# Production is a `release` branch that CI advances when `main` is green

Vercel deploys whatever reaches its production branch the moment it arrives, and this repo cannot enforce required checks (it is private on the free plan, so there is no branch protection). Making `main` the production branch would let a red build go live.

Instead, `.github/workflows/release.yml` runs on every push to `main`. It runs the whole CI workflow on that commit and, only if every check passes, fast-forwards a second branch, `release`, to it (never forced). It then dispatches `deploy.yml` on `release`, which builds and deploys to Vercel production with the Vercel CLI. The `VERCEL_TOKEN` is a team-scoped secret on the `production` GitHub environment, which only admits the `release` branch, so no other branch and no fork pull request can read it. Vercel's own Git integration is switched off for every branch in `vercel.json`, so it never creates a deployment. Previews were dropped because Hobby blocks Git-integration deployments of commits by non-owners, which left a red Vercel check on every collaborator's pull request.

Deploying through the CLI also means the commit's author does not decide whether production deploys: Vercel's Hobby plan blocks Git-integration deployments of commits by non-owners, but a token deploy from CI is allowed on Hobby (confirmed by the owner in #292).

Consequences: a red `main` stops production from moving, and GitHub's failure email is the alert. The real-browser PWA check gates every deploy. The `release` branch is never committed to by hand. `VITE_SPOTIFY_CLIENT_ID` and other build variables come from the Vercel project's production environment via `vercel pull`.

## Release may reuse a pass for an identical tree (ticket #369)

Release used to run the whole CI again on every merge, which cost about seven minutes. It now skips the checks whose result depends only on the contents of the tree (type check, lint, unit tests, build, installable-app check, end-to-end suite, screenshot suite) when it can prove that exactly this tree already passed them. The checks are defined once in `scripts/ci/checks.mjs`; the factory's final check (`pnpm ci:all`) runs the same list.

**The proof.** The last job of a CI run, `gate` in `ci.yml`, needs every other job. Only when all of them passed does it upload an artifact named `ci-passed-<git tree hash>`, where the tree hash is `git rev-parse HEAD^{tree}` of the commit CI checked out (for a pull request, GitHub's merge of the head into the base). On a push to `main`, the Release job `prior` computes the tree hash of the pushed commit and asks the GitHub API for a non-expired artifact of that name. A git tree hash names the exact content of every file, so an equal hash means the same code, lockfile, workflow files and tests. When the base branch moved after the pull request's CI ran, the trees differ, no artifact is found, and Release runs every check, as before. Artifacts expire after 14 days, after which Release also runs everything.

**What always runs again.** The dependency audit (it reads the advisory database, which changes without any commit) and the secret scan (it covers the whole history, which now includes the merge commit) are never skipped. A tree-only check is never skipped for a tree without the artifact, and `ci.yml` has no way to skip it for particular authors.

**What this trusts.** Anyone who can run a CI job in this repo can create an artifact of that name, but only after every check passed on that tree, and a tree with a weakened `ci.yml` is a different tree from the reviewed one. The `production` environment boundary is unchanged: only `release` reads it, and `deploy.yml` still builds with the production variables, so it is not shared with CI's build.

Pull requests now build once and share that build between the installable-app check, the end-to-end suite and the screenshot suite, which run in parallel. Chromium is cached by lockfile hash.

## The release commit is made by the workflow, authored as the owner (ticket #617)

Release no longer fast-forwards `release` to the `main` commit. `scripts/ci/release-commit.mjs` creates a merge commit with the same tree as the `main` commit and two parents, the previous `release` and the `main` commit, so `release` contains every `main` commit and `main` is untouched. The commit is authored with the name and email in the repository variables `RELEASE_AUTHOR_NAME` and `RELEASE_AUTHOR_EMAIL` (never in the repository), and the workflow is the committer. Vercel therefore sees the owner as author, not a contributor outside the free plan's one member. A missing variable stops Release with a message naming it. A `main` commit already in `release` adds no commit and triggers no second deploy.
