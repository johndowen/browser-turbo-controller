Replaced by ADR 0011: production is `main`, deployed when a green pull request merges; the `release` branch and its promotion workflow are removed.

# Production is a `release` branch that CI advances when `main` is green

Vercel deploys whatever reaches its production branch the moment it arrives, and this repo cannot enforce required checks (it is private on the free plan, so there is no branch protection). With one developer and the Sandcastle loop pushing straight to `main`, making `main` the production branch would let a red build go live. Instead `main` is the integration branch, and a CI workflow fast-forwards a second branch, `release`, to a `main` commit only after every check on it has passed. Vercel's production branch is `release`, so production only ever receives commits that passed CI; `main` still gets preview URLs from Vercel's Git integration.

We chose this over deploying `main` directly (fastest, but no gate) and over pull requests for everything (slower, and no real protection for a solo developer). Pull requests exist only for Dependabot updates. Superseded in part by ADR 0011: other contributors' work now reaches `main` through pull requests.

Consequences: a red `main` stops production from moving, and GitHub's failure email is the alert. The real-browser PWA check runs in the promotion step, so it gates every deploy rather than every push. The `release` branch is never committed to by hand.
