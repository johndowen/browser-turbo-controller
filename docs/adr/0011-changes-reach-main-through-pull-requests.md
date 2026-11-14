# Changes reach `main` through pull requests

The project now has more than one developer, so work no longer goes straight to `main`. Each contributor works on a branch and opens a pull request into `main`, and it merges once CI is green and the owner has reviewed it. Dependabot pull requests are unchanged. The Sandcastle factory still merges only into its clone's branch and never pushes; a pull request is opened from that branch.

This replaces the "pull requests exist only for Dependabot" sentence in ADR 0007. The rest of 0007 stands: `main` is the integration branch, and production is a `release` branch that CI advances after every check passes, so the branch protection this private repo lacks is still not needed to keep a red build out of production.

Merge other contributors' pull requests with a merge commit, never squash. Vercel is on the Hobby plan, which does not support collaborators on private repositories, so it blocks any deployment whose head commit is authored by someone who is not the owner. A squash commit takes the pull request author as its author and was blocked; a merge commit is authored by whoever clicks merge. This stops mattering if the plan moves to Pro and contributors join the Vercel team.

We chose this over keeping direct merges to `main` (fast, but it skips review of another person's work) and over required reviews for every change (no enforcement is available on this plan, so it would rest on habit).
