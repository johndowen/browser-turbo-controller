# 0016. The e2e suite starts from a saved set-up app

## Status

Accepted

## Context

`pnpm test:e2e` has a budget of 60 seconds (ticket #285). Most tests spent
their time clicking through first-run setup before testing anything.

## Decision

- `e2e/global-setup.ts` runs first-run setup once (FTP 200) and saves the
  browser storage, including IndexedDB, to the `setup-done.json` file in the `.state` folder under `e2e`
  (git-ignored). Every test starts from it (`use.storageState`).
- Tests of setup itself, or that need no FTP, opt out with
  `test.use({ storageState: FRESH_STATE })` and call `completeSetup` with
  `{ fresh: true }` or a null FTP.
- Four workers locally and on CI. Every width of the layout sweep is kept.
- `e2e/wall-time-reporter.ts` prints the wall time, the slowest tests and the
  busy time per spec file at the end of every run.
