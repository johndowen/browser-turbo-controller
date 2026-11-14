# Lactic Lair

A client-only browser app for writing structured Workouts, riding them on a Bluetooth Turbo and reviewing the Ride afterwards. Chromium desktop and Android only (see ADR 0002).

## Run

Requires Node 22+ and pnpm 10.

```sh
pnpm install
pnpm dev        # start the app locally (Vite dev server)
pnpm test       # run the Vitest unit/contract/static checks
pnpm test:e2e   # build and run Playwright browser journeys (install Chromium first)
pnpm typecheck  # type check every package
pnpm build      # production build of the web app into packages/web/dist
pnpm lint       # Biome format + lint check (what CI runs)
pnpm lint:fix   # auto-fix formatting and safe lint problems
```

## Spotify sign-in locally

`pnpm dev` serves the app at `http://127.0.0.1:5173` (fixed port). Spotify refuses `localhost` as a redirect URI, so open that address and register `http://127.0.0.1:5173/spotify-callback.html` as a redirect URI in your Spotify app, next to the production one. Set `VITE_SPOTIFY_CLIENT_ID` to its client ID.

## Layout

- `packages/core` — the headless, DOM-free core: all domain logic and the main test seam. Its TypeScript configuration leaves out the DOM library and confines imports to `packages/core/src`, so using a browser API or importing UI code is a compile error.
- `packages/web` — the React + Vite single-page app, a thin shell over the core.

## Browser E2E tests

Playwright runs the production app in Chromium with the layout specs at phone (390) and desktop (1280) widths and every other spec once on desktop. Install the browser once with `pnpm exec playwright install chromium`, then run `pnpm test:e2e`. The Ride journeys use the existing simulated Turbo and Playwright virtual time to check a 60-minute Workout at 20 minutes, 50 minutes and completion in seconds. See [the E2E guide](e2e/README.md) for commands, coverage mapping and the rationale for retaining unit-only Vitest cases. CI runs these journeys alongside the existing PWA browser check and keeps failure artifacts.

## Deploy

The `web` package deploys to Vercel as a static single-page app using `vercel.json` at the repository root. Once the repository is imported into a Vercel project, every push and pull request gets an HTTPS preview URL.

## Coverage floor

CI runs `pnpm test:coverage` (Vitest, v8 provider) for `core` and `web` and shows each package's summary on the run page. Production sources are measured, including the Web Bluetooth adapter tested against a fake. Test files and `packages/web/src/testing/**` (test-only Bluetooth fakes) are excluded in the package coverage configurations.

The floor is the `thresholds` block in `packages/core/vitest.config.ts` and `packages/web/vite.config.ts`, set just under the measured level. CI fails if coverage falls below it. It only ever rises:

1. Run `pnpm test:coverage` and read the summary.
2. If a metric is more than a point or so above its floor, raise the floor to just under the new level (round down).
3. Do this in the same change that added the tests. Never lower a floor to make CI pass; add tests instead.

## Security checks in CI

Two jobs, each its own result on GitHub:

- **Dependency audit** runs `pnpm audit --audit-level high` and fails on high or critical vulnerabilities. It reads only the lockfile, so it needs no install. Fix it by upgrading the dependency (Dependabot usually opens that PR), or add a `pnpm.overrides` entry to force a patched version of a transitive dependency. If nothing is patched yet, add the advisory ID to `pnpm.auditConfig.ignoreGhsas` in `package.json` with a note on why it is safe.
- **Secret scan** runs gitleaks over the full git history and fails on any detected secret. Output is redacted. If it is real: revoke and rotate the secret first (removing it from history does not make it safe again), then remove it. If it is a false positive: add an `[allowlist]` entry (path, regex or commit) in a `.gitleaks.toml` at the repo root, or put the finding's fingerprint on its own line in `.gitleaksignore`. Run it locally with `gitleaks git --redact .`.

## Domain docs

- `GLOSSARY.md` — the domain vocabulary (Turbo, Rider, Workout, Step, Ride File, ...). Use these terms in code and docs.
- `docs/adr/` — architecture decisions.
- The v1 spec is GitHub issue #1.

## Offline / install check

`scripts/verify-pwa.mjs` loads the built app in Chromium, waits for the service worker, checks installability errors and the manifest, then reloads and opens a new tab with the network off. It exits non-zero if any of that fails. CI runs it as the **Browser check** job (`pnpm build`, then `pnpm verify:pwa`). Locally: `pnpm build && pnpm exec playwright-core install chromium && pnpm verify:pwa`. Not verifiable without hardware: a Bluetooth chooser in the installed window.

## Release promotion (what is in production)

Per ADR 0007, Vercel's production branch is `release`, and nobody commits to it by hand. The **Promote to release** workflow (`.github/workflows/promote.yml`) runs after the CI workflow finishes on a push to `main`. Only if every CI job succeeded, including the Browser check, it fast-forwards `release` to that `main` commit. If any job is red, `release` stays put, nothing deploys, and GitHub's failure email is the alert. The push is never forced, so history is never rewritten; if `release` already contains the commit (a newer one was promoted first), the run does nothing.

To see which commit is in production: `git fetch && git rev-parse origin/release`, or open the `release` branch on GitHub. Its Vercel deployment is the production one.

One-time setup: set the Vercel project's production branch to `release`. The workflow creates the branch on its first green run.

## Checks and the pre-commit hook

`pnpm check` runs the type check, Biome and the tests, and fails if any fail. A lefthook pre-commit hook runs it before every commit; it installs itself on `pnpm install` (via `prepare`, which never fails the install). Skip it in an emergency with `git commit --no-verify`.
