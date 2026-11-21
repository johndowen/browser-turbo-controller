# Changes reach `main` through pull requests

The project now has more than one developer, so work no longer goes straight to `main`. Each contributor works on a branch and opens a pull request into `main`, and it merges once CI is green and the owner has reviewed it. Dependabot pull requests are unchanged. The Sandcastle factory merges tickets into its clone's branch and, when the loop ends with every ticket done, pushes that feature branch and opens or updates the pull request from it. It never pushes `main` or `release` (guardrail `factory-push`).

ADR 0007 still decides how production moves: CI re-runs on `main` after a merge, and only a green commit reaches `release` and is deployed to Vercel production from CI. The pull request is the review gate; the post-merge CI run catches two individually green pull requests that break `main` together, and production does not move in that case.

Merge other contributors' pull requests with a merge commit rather than squash, as a convention that keeps authorship visible. It is no longer needed to get past Vercel: Vercel's Hobby plan blocks Git-integration deployments of commits by non-owners, but production now deploys from CI with a token, so the author does not matter.

We chose this over keeping direct merges to `main` (fast, but it skips review of another person's work) and over required reviews for every change (no enforcement is available on this plan, so it would rest on habit).
