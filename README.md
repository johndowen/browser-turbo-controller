# Lactic Lair

A client-only browser app for writing structured Workouts, riding them on a Bluetooth Turbo and reviewing the Ride afterwards. Chromium desktop and Android only (see ADR 0002).

## Run

Requires Node 22+ and pnpm 10.

```sh
pnpm install
pnpm dev        # start the app locally (Vite dev server)
pnpm test       # run the tests
pnpm typecheck  # type check every package
pnpm build      # production build of the web app into packages/web/dist
pnpm lint       # Biome format + lint check (what CI runs)
pnpm lint:fix   # auto-fix formatting and safe lint problems
```

## Layout

- `packages/core` — the headless, DOM-free core: all domain logic and the main test seam. Its TypeScript configuration leaves out the DOM library and confines imports to `packages/core/src`, so using a browser API or importing UI code is a compile error.
- `packages/web` — the React + Vite single-page app, a thin shell over the core.

## Deploy

The `web` package deploys to Vercel as a static single-page app using `vercel.json` at the repository root. Once the repository is imported into a Vercel project, every push and pull request gets an HTTPS preview URL.

## Coverage floor

CI runs `pnpm test:coverage` (Vitest, v8 provider) for `core` and `web` and shows each package's summary on the run page. Everything is measured; the only exclusion is `packages/web/src/webBluetooth.ts`, the one file that calls the browser's real Bluetooth and cannot run in a unit test (named, with its reason, in `packages/web/vite.config.ts`).

The floor is the `thresholds` block in `packages/core/vitest.config.ts` and `packages/web/vite.config.ts`, set just under the measured level. CI fails if coverage falls below it. It only ever rises:

1. Run `pnpm test:coverage` and read the summary.
2. If a metric is more than a point or so above its floor, raise the floor to just under the new level (round down).
3. Do this in the same change that added the tests. Never lower a floor to make CI pass; add tests instead.

## Domain docs

- `GLOSSARY.md` — the domain vocabulary (Turbo, Rider, Workout, Step, Ride File, ...). Use these terms in code and docs.
- `docs/adr/` — architecture decisions.
- The v1 spec is GitHub issue #1.

## Offline / install check

`scripts/verify-pwa.mjs` loads the built app in Chromium, waits for the service worker, checks installability errors, then reloads and opens a new tab with the network off. Verified in Chromium 158: installable with no errors, loads offline, `navigator.bluetooth` present. Not verifiable without hardware: a Bluetooth chooser in the installed window (installed windows share the same browser Web Bluetooth stack).

## Checks and the pre-commit hook

`pnpm check` runs the type check, Biome and the tests, and fails if any fail. A lefthook pre-commit hook runs it before every commit; it installs itself on `pnpm install` (via `prepare`, which never fails the install). Skip it in an emergency with `git commit --no-verify`.
