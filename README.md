# Browser Turbo Controller

A client-only browser app for writing structured Workouts, riding them on a Bluetooth Turbo and reviewing the Ride afterwards. Chromium desktop and Android only (see ADR 0002).

## Run

Requires Node 22+ and pnpm 10.

```sh
pnpm install
pnpm dev        # start the app locally (Vite dev server)
pnpm test       # run the tests
pnpm typecheck  # type check every package
pnpm build      # production build of the web app into packages/web/dist
```

## Layout

- `packages/core` — the headless, DOM-free core: all domain logic and the main test seam. Its TypeScript configuration leaves out the DOM library and confines imports to `packages/core/src`, so using a browser API or importing UI code is a compile error.
- `packages/web` — the React + Vite single-page app, a thin shell over the core.

## Deploy

The `web` package deploys to Vercel as a static single-page app using `vercel.json` at the repository root. Once the repository is imported into a Vercel project, every push and pull request gets an HTTPS preview URL.

## Domain docs

- `GLOSSARY.md` — the domain vocabulary (Turbo, Rider, Workout, Step, Ride File, ...). Use these terms in code and docs.
- `docs/adr/` — architecture decisions.
- The v1 spec is GitHub issue #1.
