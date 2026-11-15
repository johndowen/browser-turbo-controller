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

| Check                                   | Before                                     | Now                                                                                                                |
| --------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Type check, lint, unit tests, audit     | own CI job                                 | same job; the factory runs it too                                                                                  |
| Build                                   | Build job and again inside Browser check   | Build job, and each browser shard builds for itself (#381, #384)                                                   |
| Installable-app check, e2e, screenshots | one serial Browser check                   | 4 parallel shards: each runs a quarter of e2e and of screenshots; shard 1 also runs the PWA check; Chromium cached |
| Secret scan                             | CI job with gitleaks; the sandbox had none | `scripts/ci/secret-scan.mjs` in CI and the factory; gitleaks in the Docker image, checked by preflight             |
| Release                                 | whole CI again                             | tree-only checks skipped only for a tree that already passed (ADR 0007); audit and secret scan always run          |
| Factory final check                     | `pnpm check`, build, e2e                   | `pnpm check`, then `pnpm ci:all`: all nine checks above                                                            |

No check was removed, made advisory or skipped for some authors. The list lives in `scripts/ci/checks.mjs`; `scripts/ci/checks.test.mjs` fails when `ci.yml` and the list differ.

Builds on the way to production after: pull request 5 (the Build job and one per browser shard); Release 0 (identical tree) or 5; Deploy 1. Total 6 for an identical tree, up from 5, and 11 otherwise. This criterion ("fewer builds") is not met: #381 and #384 chose a build per shard, which costs about 20s of parallel work per shard and removed about 4 minutes from the critical path. Installs: 8 per pull request run (one per job that installs), served by the pnpm cache.

## After the change (measured 2026-11-15, PR #386 and its Release)

| Stage                                                       | Before       | After        | Target            |
| ----------------------------------------------------------- | ------------ | ------------ | ----------------- |
| CI on a pull request (run 43722054329)                      | 7m25 mean    | 3m00         | 5m30 or less: met |
| Release, identical tree (run 43723064454)                   | 7m31 mean    | 0m36         |                   |
| Deploy (run 43723115856)                                    | 1m07 mean    | 1m03         |                   |
| Merge to live, identical tree (Release start to Deploy end) | 8m15 to 8m39 | 1m37         | 2m or less: met   |
| Merge to live, tree differs                                 |              | not measured | 7m or less        |

CI critical path is now the four browser shards (2m16 to 2m38 each); every other job took 7 to 40s. Release on the identical tree ran only the proof lookup, the dependency audit and the secret scan, then promoted: Type check, Tests, Build, Biome and Browser jobs were skipped (shown skipped in the run, not absent). The proof is the artifact `ci-passed-<tree hash>` that the pull request's gate job uploaded (`ci-passed-6d0cabdd300e890d6d8cc1f6f2ca11c8ed5d2b78`).

Still unmeasured: merge to live when the merged tree differs from any tree that passed (needs a merge after `main` moved), and the documented failing-check run. Both are in #379.
