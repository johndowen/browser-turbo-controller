Amended by ADR 0011 (contributors reach `main` through pull requests) and by the CI-driven deploy below. Production deploys from CI, not from Vercel's Git integration.

# Production is a `release` branch that CI advances when `main` is green

Vercel deploys whatever reaches its production branch the moment it arrives, and this repo cannot enforce required checks (it is private on the free plan, so there is no branch protection). Making `main` the production branch would let a red build go live.

Instead, `.github/workflows/release.yml` runs on every push to `main`. It runs the whole CI workflow on that commit and, only if every check passes, fast-forwards a second branch, `release`, to it (never forced). It then dispatches `deploy.yml` on `release`, which builds and deploys to Vercel production with the Vercel CLI. The `VERCEL_TOKEN` is a team-scoped secret on the `production` GitHub environment, which only admits the `release` branch, so no other branch and no fork pull request can read it. Vercel's own Git integration is switched off for every branch in `vercel.json`, so it never creates a deployment. Previews were dropped because Hobby blocks Git-integration deployments of commits by non-owners, which left a red Vercel check on every collaborator's pull request.

Deploying through the CLI also means the commit's author does not decide whether production deploys: Vercel's Hobby plan blocks Git-integration deployments of commits by non-owners, but a token deploy from CI is allowed on Hobby (confirmed by the owner in #292).

Consequences: a red `main` stops production from moving, and GitHub's failure email is the alert. The real-browser PWA check gates every deploy. The `release` branch is never committed to by hand. `VITE_SPOTIFY_CLIENT_ID` and other build variables come from the Vercel project's production environment via `vercel pull`.
