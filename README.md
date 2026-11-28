# Lactic Lair

A browser app for writing structured Workouts, riding them on a Bluetooth Turbo and reviewing the Ride afterwards. Chromium desktop and Android only.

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

## Remote on a real phone locally

iOS restricts insecure pages, so a plain `http://` Wi-Fi address won't do for the Remote. Run:

```sh
pnpm dev:lan
```

It needs `openssl`, makes a self-signed certificate once (in `.dev-cert/`, git-ignored) and serves the app over HTTPS on this machine's Wi-Fi address. It prints the address, like `https://192.168.1.20:5173/`.

1. Put the phone on the same Wi-Fi as the computer.
2. On the computer, open the printed address, go to Devices and choose Pair a Remote. The QR code opens the Remote page on the phone.
3. The phone warns that the certificate is not trusted. Accept it once (Safari: Show Details, then visit this website). The warning comes back if the computer's Wi-Fi address changes.
4. To open the Remote like an app, use Share, then Add to Home Screen. It opens on the Remote page and keeps the screen awake while connected.

## Spotify sign-in locally

`pnpm dev` serves the app at `http://127.0.0.1:5173` (fixed port). Spotify refuses `localhost` as a redirect URI, so open that address and register `http://127.0.0.1:5173/spotify-callback.html` as a redirect URI in your Spotify app, next to the production one. Set `VITE_SPOTIFY_CLIENT_ID` to its client ID.

## Apple Music sign-in locally

Apple Music needs a developer token signed with your MusicKit private key. In the Apple Developer portal, create a Media ID with MusicKit and a key with Media Services for it, download the `.p8` file once and keep it outside this repo. Then sign a token with your Team ID and the Key ID:

```sh
node scripts/apple-music-token.mjs <team-id> <key-id> ~/.keys/AuthKey_XXXX.p8
```

It prints the token and its expiry date, at most six months away. Set the token as `VITE_APPLE_MUSIC_TOKEN` in your local env and in Vercel, then rebuild. The token is not a secret (it ships in the app); the `.p8` file is, and never goes into the repo, a ticket or a chat. When the token expires, sign a new one.

The suggested tracks carry an Apple Music catalog ID for the UK storefront. To find them again (for example after adding suggested tracks), run:

```sh
VITE_APPLE_MUSIC_TOKEN=<token> node scripts/apple-music-match.mjs
```

It writes the IDs it is sure of into `packages/core/src/suggestedTracks.ts` and prints the tracks it could not match, or matched doubtfully, for a person to review.

## Layout

- `packages/core` — the headless, DOM-free core: all domain logic and the main test seam. Its TypeScript configuration leaves out the DOM library and confines imports to `packages/core/src`, so using a browser API or importing UI code is a compile error.
- `packages/web` — the React + Vite single-page app, a thin shell over the core.

## Browser E2E tests

Playwright runs the production app in Chromium with the layout specs at phone (390) and desktop (1280) widths and every other spec once on desktop. Install the browser once with `pnpm exec playwright install chromium`, then run `pnpm test:e2e`. The Ride journeys use the existing simulated Turbo and Playwright virtual time to check a 60-minute Workout at 20 minutes, 50 minutes and completion in seconds. See [the E2E guide](e2e/README.md) for commands, coverage mapping and the rationale for retaining unit-only Vitest cases. CI runs these journeys alongside the existing PWA browser check and keeps failure artifacts.

## Deploy

The `web` package deploys to Vercel as a static single-page app using `vercel.json` at the repository root. `vercel.json` turns Vercel's Git integration off for every branch, so production comes only from CI and pull requests get no Vercel check or preview. Hobby blocks Git-integration deployments of commits by anyone but the owner, which left a red Vercel check on every collaborator's pull request.

## Coverage floor

CI runs `pnpm test:coverage` (Vitest, v8 provider) for `core` and `web` and shows each package's summary on the run page. Production sources are measured, including the Web Bluetooth adapter tested against a fake. Test files and `packages/web/src/testing/**` (test-only Bluetooth fakes) are excluded in the package coverage configurations.

The floor is the `thresholds` block in `packages/core/vitest.config.ts` and `packages/web/vite.config.ts`, set just under the measured level. CI fails if coverage falls below it. It only ever rises:

1. Run `pnpm test:coverage` and read the summary.
2. If a metric is more than a point or so above its floor, raise the floor to just under the new level (round down).
3. Do this in the same change that added the tests. Never lower a floor to make CI pass; add tests instead.

## Security checks in CI

Two jobs, each its own result on GitHub:

- **Dependency audit** runs `pnpm audit --audit-level high` and fails on high or critical vulnerabilities. It reads only the lockfile, so it needs no install. Fix it by upgrading the dependency (Dependabot usually opens that PR), or add a `pnpm.overrides` entry to force a patched version of a transitive dependency. If nothing is patched yet, add the advisory ID to `pnpm.auditConfig.ignoreGhsas` in `package.json` with a note on why it is safe.
- **Where security tickets come from:** the scheduled gardener run files tickets for vulnerable dependencies, and any ticket labelled `security` goes to the one security owner named in `factory.settings.json`, who works them in the security lane (`security/<name>` branches).
- **Secret scan** runs gitleaks over the full git history and fails on any detected secret. Output is redacted. If it is real: revoke and rotate the secret first (removing it from history does not make it safe again), then remove it. If it is a false positive: add an `[allowlist]` entry (path, regex or commit) in a `.gitleaks.toml` at the repo root, or put the finding's fingerprint on its own line in `.gitleaksignore`. Run it locally with `gitleaks git --redact .`.

## Domain docs

- `GLOSSARY.md` — the domain vocabulary (Turbo, Rider, Workout, Step, Ride File, ...). Use these terms in code and docs.
- The v1 spec is GitHub issue #1.

## Offline / install check

`scripts/verify-pwa.mjs` loads the built app in Chromium, waits for the service worker, checks installability errors and the manifest, then reloads and opens a new tab with the network off. It exits non-zero if any of that fails. CI runs it as the **Browser check** job (`pnpm build`, then `pnpm verify:pwa`). Locally: `pnpm build && pnpm exec playwright-core install chromium && pnpm verify:pwa`. Not verifiable without hardware: a Bluetooth chooser in the installed window.

## Production

Production is deployed from `main` by one workflow run. A push to `main` runs `.github/workflows/ci.yml` (named "CI and deploy"): the full CI first, then, only if every check passed, `.github/workflows/deploy.yml` builds with the Vercel CLI (`production-build`), and the `deploy` job downloads that build and runs `vercel deploy --prebuilt --prod`; then the smoke check (`factory/scripts/ci/smoke-check.mjs`) fetches the live site, fails if it does not answer successfully within 15 seconds, and, when the site exposes `/version.json` with a `commit`, fails if that is not the deployed commit. The run fails if any of those fail, so its result is the deploy's real result. A red `main` never reaches production. Pushes to `main` run one at a time and are never cancelled, so two quick merges deploy in order; the deploy job also runs in the `production-deploy` group, one at a time.

To redeploy an earlier commit of `main`: Actions, "CI and deploy", Run workflow on `main`, and paste the commit hash into `sha` (or `gh workflow run ci.yml --ref main -f sha=<commit>`). It runs the full CI on that commit and refuses a commit that is not on `main`.

Setup: the `production` GitHub environment (deployment branches: `main`) holds the secret `VERCEL_TOKEN` (scoped to this team) and the variables `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`. Build variables such as `VITE_SPOTIFY_CLIENT_ID` are read from the Vercel project's Production environment by `vercel pull`.

Accounts stay off until the Owner sets them up: create a Clerk project (Google and email code) and a Neon database on the Vercel Marketplace, set `VITE_CLERK_PUBLISHABLE_KEY` as a build variable, and `CLERK_SECRET_KEY`, `DATABASE_URL` and `TOKEN_KEYS` (the connection-token encryption keys, see `docs/token-key-rotation.md`) as function secrets. Until `VITE_CLERK_PUBLISHABLE_KEY` is set the Account button is hidden and the app behaves as before. Redirect Google sign-in back to `/settings?account=1`. Set `CRON_SECRET` (any long random string) as a function secret too: the daily job `/api/purge-workouts` in `vercel.json` uses it to remove Workout and planned Workout delete markers older than 30 days. Finished Rides need a Vercel Blob store (private) connected to the project, which sets `BLOB_READ_WRITE_TOKEN`; the daily job `/api/purge-ride-files` uses `CRON_SECRET` to remove Ride Files that have no row.

The Clerk calls are pinned by a contract test (`packages/web/src/clerkContract.test.ts`) that runs in the normal tests with no network and no Clerk key, from recorded responses in `packages/web/src/clerkRecorded/responses.json`. To refresh the recorded responses by hand, make each call (sign-up, code request, code submission, a wrong code, a rejected request) against a Clerk development instance with a `+clerk_test` address and code 424242, copy the JSON Clerk returns into that file, and run `pnpm test`.

To see which commit is in production, open the latest production deployment in Vercel.

## Releasing the factory package

The factory prepares a release pull request on a `release/v<version>` branch: the version bump (patch for fixes, minor when a merged ticket is labelled `enhancement`, major when one is labelled `breaking`) and release notes that list the merged tickets and say "Safe to take" or "Needs a project change" (a `breaking` or `needs-project-change` ticket). The notes name no Rider and no secret. **Only the owner merges the release pull request.** Publishing cannot be undone, so it is a one-way door.

After the merge, `.github/workflows/factory-publish.yml` publishes the private package to GitHub Packages (`https://npm.pkg.github.com`, scope the owner's lowercase login) and tags the version. It runs only for a merged `release/` pull request, only from the default branch, only while the repository is private, and uses only the built-in workflow token with package write permission: no stored publish secret. Every other change publishes and tags nothing. A manual run defaults to a dry run, which packs the package and publishes nothing. Code: `factory/scripts/publish/publish.mjs`, tested in `publish.test.mjs`.

## Checks and the pre-commit hook

`pnpm check` runs the type check, Biome and the tests, and fails if any fail. A lefthook pre-commit hook runs it before every commit; it installs itself on `pnpm install` (via `prepare`, which never fails the install). Skip it in an emergency with `git commit --no-verify`.
