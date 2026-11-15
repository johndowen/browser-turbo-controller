# Factory checks and merge-to-production cycle time (#369)

## Before the change (GitHub run timestamps, 2026-11-15, from the ticket)

| Stage                                       | Runs | Range        | Mean |
| ------------------------------------------- | ---- | ------------ | ---- |
| CI on a pull request                        | 8    | 6m33 to 8m12 | 7m25 |
| Release (re-runs CI, then promotes)         | 9    | 6m21 to 8m23 | 7m31 |
| Deploy                                      | 8    | 0m57 to 1m35 | 1m07 |
| Merge to live (Release start to Deploy end) | 1    | 8m15         |      |

The Browser check (8m09 of CI; 7m00 of Release) set the pace, serial: install, build, Chromium download (~20s), PWA check, e2e (~200s), screenshots (~230s). Every other job took 7 to 50 seconds.

Builds and installs per path, before: pull request CI 2 builds (Build, Browser check) and 5 installs; Release 2 builds and 5 installs; Deploy 1 build and 1 install. A merge to live: 5 builds, 11 installs. Critical path: Browser check, then Release's copy of it.

## What changed

| Check                                   | Before                                     | Now                                                                                                       |
| --------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Type check, lint, unit tests, audit     | own CI job                                 | same job; the factory runs it too                                                                         |
| Build                                   | Build job and again inside Browser check   | one Build job; its output (`web-dist`) is shared                                                          |
| Installable-app check, e2e, screenshots | one serial Browser check                   | three parallel jobs on the shared build; Chromium cached                                                  |
| Secret scan                             | CI job with gitleaks; the sandbox had none | `scripts/ci/secret-scan.mjs` in CI and the factory; gitleaks in the Docker image, checked by preflight    |
| Release                                 | whole CI again                             | tree-only checks skipped only for a tree that already passed (ADR 0007); audit and secret scan always run |
| Factory final check                     | `pnpm check`, build, e2e                   | `pnpm check`, then `pnpm ci:all`: all nine checks above                                                   |

No check was removed, made advisory or skipped for some authors. The list lives in `scripts/ci/checks.mjs`; `scripts/ci/checks.test.mjs` fails when `ci.yml` and the list differ.

Builds on the way to production after: pull request 1; Release 0 (identical tree) or 1; Deploy 1 (it needs the production variables, so it cannot reuse CI's build). Total 2 or 3, down from 5. Installs go up inside CI (one per parallel job, 7 instead of 5) but each is served by the pnpm cache and runs in parallel; Release with an identical tree installs only in Deploy.

## After the change

Not measured. This work was done in a sandbox that cannot push or run GitHub Actions, so there are no timings from real runs. The targets (pull request CI 5m30 or less; merge to live 2m or less for an identical tree, 7m or less otherwise) are the estimates in the ticket (about 5m, 1m40, 6m30), based on the e2e suite now taking about 46s (ADR 0016), the screenshot suite about 230s running in parallel with it, and the Release skip. Measure after the first pull request and Release run on this change and record the figures here.
