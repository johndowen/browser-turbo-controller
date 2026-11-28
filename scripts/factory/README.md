# Factory commands

Every developer runs their own factory, on their own machine, for the tickets assigned to them. One command drives it, `pnpm factory <verb>` (`node factory/scripts/factory/factory.mjs <verb>`), the same on WSL, Linux, macOS and a cloud host. It needs only Node on the `PATH` (no login shell, no Windows wrapper). Add `--json` to any verb to print one JSON object (`verb`, `ok`, `error`, `data`, `output`) instead of text; every verb exits non-zero on failure.

| Verb                             | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `launch`                         | Starts the loop detached. It stops with a `preflight:` line if the token, branch, working tree or sandbox is not ready, and says what to do. `--resume` waits for Docker and starts only if no loop runs; `--install-supervision` (`--print` to show it) adds the `@reboot` cron entry that resumes it after a reboot.                                                                                                                                                                                                                |
| `status`                         | A verdict line first (see below), why the last run ended, each ticket's outcome (which gate failed) and the final browser suite result, then the checkout's branch and sandbox, your human queue, whether the loop is running, its latest log, and the tickets the next launch would pick up.                                                                                                                                                                                                                                         |
| `group <feature/name> <tickets>` | Groups tickets to a branch (see Grouping).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `verify [ref]`                   | Runs `pnpm check`, `pnpm build` and `pnpm test:e2e` on a clean export of the ref (default `HEAD`): in the image on Docker, on the host otherwise.                                                                                                                                                                                                                                                                                                                                                                                     |
| `ship [--dry-run]`               | Pushes the feature branch to origin and opens (or updates) its pull request into `main`, with a body in the pr template (`factory/scripts/ci/pr-body.mjs`, checked by the "Pull request body" workflow). Never pushes to `main`. `--open-only` stops once the pull request is open. Otherwise it waits for CI up to `SHIP_CI_LIMIT_SECONDS` (default 900), then stops without merging and exits non-zero, merges a two-way door when green, and notifies you (`SHIP_NOTIFY_CMD`, else a desktop notification) of merged, held or red. |
| `branch <name>`                  | Creates `feature/<name>` and its worktree (`<checkout>-wt`) off `main`, installs dependencies and creates the group label. Refuses `main`, a `security/` name and a branch that exists. `branch --security <name>` makes a `security/<name>` lane.                                                                                                                                                                                                                                                                                    |
| `stop`                           | Ends this checkout's loop and removes its sandbox containers. Unmerged ticket branches and the feature branch are left alone.                                                                                                                                                                                                                                                                                                                                                                                                         |
| `sync`                           | Merges `origin/main` into the feature branch when it is behind, does nothing when it is not, and on a conflict names the conflicting files and leaves the branch as it was.                                                                                                                                                                                                                                                                                                                                                           |
| `doctor`                         | Checks Docker, the sandbox image, agent auth, gitleaks and the browser libraries, and names each missing prerequisite with the one thing to do about it.                                                                                                                                                                                                                                                                                                                                                                              |

**The verdict line.** `status` opens, and `launch` ends, with one line about this checkout's loop: `WORKING: <agent> on #<ticket>`, `DONE: ready to ship` (or the pull request link once one exists), or `STOPPED: <the error line>`. Each run's log is named `~/sandcastle-run-<branch>-<time>.log`, and `status` and `launch` read only this checkout's latest one and report RUNNING only for a loop started from this checkout's folder. The ticket list is headed `next launch would pick up:` because it previews the next launch. The verdict comes from `factory/scripts/factory/verdict.mjs`, tested in `verdict.test.mjs`.

**Shipping at the end.** A loop that ends with every ticket done and its merge passed runs `ship --open-only` itself: it pushes the feature branch and opens or updates the pull request. It ships nothing, and the log's `Ship:` line (shown in the `DONE:` verdict) says why, when the loop failed, the branch is behind `origin/main`, or it has nothing beyond `origin/main`. Set `FACTORY_SHIP=off` in the environment or `.sandcastle/factory.env` to stop after merging. The decision is `factory/.sandcastle/shipDecision.ts`; the rule that the factory never pushes `main` is the `factory-push` check (`factory/scripts/checks/pushRules.mjs`).

Where they run:

**Settings in new worktrees.** A worktree gets `.sandcastle/.env` and `.sandcastle/factory.env` as links to the main checkout's copies from the lefthook `post-checkout` hook (`factory/scripts/factory/link-settings.mjs`, installed by `pnpm install`); a file the worktree already has is kept. Run `node factory/scripts/factory/link-settings.mjs` to link by hand. Preflight names the main checkout's `.env` and an `ln -sf` command when the worktree's lacks a token it has.

- **Any host:** from the checkout, usually a feature worktree made with `pnpm factory branch <name>`: `pnpm factory launch`. On macOS launch from a normal terminal (or `! pnpm factory launch` in Claude Code), not from a shell that is already sandboxed, because macOS cannot nest Seatbelt sandboxes. `launch` keeps the Mac awake (`caffeinate -i`) while the loop runs. Closing the lid still sleeps it unless it is on power with an external display.
- **Windows:** run everything inside WSL2, against the clone at `~/projects/browser-turbo-controller`.
- Set `FACTORY_CLONE` to point any of them at another checkout.

`.sandcastle/.env` is per checkout: the loop reads the copy next to it (on Windows, the WSL clone's, not the Windows checkout's).

## Factory paths and app paths

One place says which paths count as which (`factory/scripts/ci/scope.mjs`, tested in `factory/scripts/ci/scope.test.mjs`). CI's `Scope` job and the pre-commit hook (`factory/scripts/ci/precommit.mjs`) both read it.

- **Factory:** `.sandcastle/`, `scripts/factory/`, `scripts/checks/`, `scripts/ci/`, `scripts/gardener/`, the gardener, pull-request-body and triage workflows, `.github/triage/`, `lefthook.yml`, `factory.settings.json`, the gitleaks files, `CLAUDE.md`, `docs/owner-rules.md`.
- **Shared (runs everything):** `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `package.json`, `.github/workflows/ci.yml`, `biome.json`, `knip.json`, `patches/`.
- **App:** every other path.

A factory-only change skips the app unit tests, the build, the browser shards and the deploy; an app-only change skips Repo checks and the factory tests. Type check, lint, dead code, audit and secret scan always run. "All checks passed" always reports and fails if a check that should have run did not. A diff that cannot be read runs everything. The door rule (`factory/scripts/ci/door.mjs`) is unchanged.

## Sandboxes

Agents run in the sandbox the [Sandcastle docs](https://github.com/mattpocock/sandcastle/blob/main/docs/guide/sandbox-providers.md) describe. The default depends on the OS, and `FACTORY_SANDBOX` in `.sandcastle/factory.env` overrides it:

| Sandbox    | Default on | What it needs on the host                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `seatbelt` | macOS      | macOS 14+, and the tools the agents use: Node 22, pnpm via corepack (`corepack enable pnpm`), `claude`, `gh`, `jq`, `git`, and Playwright's Chromium (`pnpm exec playwright install chromium`).                                                                                                                                                                                                                                                 |
| `bwrap`    | (opt in)   | Bubblewrap (`sudo apt install bubblewrap`; on Ubuntu 24.04+ the AppArmor fix preflight prints) and the same tools as `seatbelt`.                                                                                                                                                                                                                                                                                                                |
| `docker`   | elsewhere  | Docker Desktop (with WSL integration on Windows) and the image `sandcastle:browser-turbo-controller`, built from the layers under `factory/.sandcastle/image` (base, the stack named by `imageStack` in `factory.settings.json`, and the optional `imageProjectLayer`; compose with `node factory/.sandcastle/image/compose.mjs > Dockerfile`) with `pnpm exec sandcastle docker build-image --image-name sandcastle:browser-turbo-controller`. |

A native sandbox (`seatbelt`, `bwrap`) runs your own tools with a fresh, private home, so the agents cannot see your `claude` or `gh` logins: they use the tokens in `.sandcastle/.env`. Each agent gets its own pnpm store and its own browser-test port. The Playwright browsers are shared read-only. Two Seatbelt fixes live in the repo: a pnpm patch to Sandcastle lets Chromium register its own Mach services, and each sandbox gets a writable temp dir for Claude Code (`CLAUDE_CODE_TMPDIR`). Docker on a Mac does not work (the planner sees the Mac's `node_modules`), so keep `seatbelt` there. Homebrew's pnpm cannot switch to the pinned version inside the sandbox, so corepack's pnpm must come first on `PATH`; `launch` runs `corepack enable`, and preflight says so if it is wrong.

**How the patched sandbox library is delivered.** The built factory package declares every module its files import (the sandbox library and `zod`) in `dependencies` and bundles them (`bundleDependencies`), copied from this repo's `node_modules`, so the pnpm patch under `patches/` is already applied inside the tarball and a clean project needs no pnpm configuration or registry to run it. To update the library: change its version in `package.json`, regenerate the patch with pnpm's patch command, reinstall, and rebuild; `scripts/factory/rehearse.test.mjs` fails if an entry point (`docker`, `seatbelt`, `bwrap`) does not resolve from the packed tarball or the patch is missing. The package exports are the command line, the config reader, the package-root helper and the package file, and nothing else.

A collaborator on a repo in someone else's personal account cannot use a fine-grained token there: use a classic token with the `repo` scope (see `factory/.sandcastle/.env.example`). Preflight checks that the token can read this repo's issues.

## Which tickets a factory picks up

Only open `ready-for-agent` tickets that match the clone's **filter**. Spec tickets and tickets with an open blocker are skipped whatever the filter. `status` lists the same tickets `launch` will run, then counts the ready tickets outside the filter and says why (for example `assigned to bob`, `no assignee`).

The filter is GitHub issue search terms: `assignee:<login>` (or `assignee:@me`), `label:<name>`, `no:assignee`, `no:label`, `has:assignee`, `has:label`, and a leading `-` to negate `assignee:` or `label:`. Terms are ANDed. Set it with `FACTORY_FILTER=...` in the environment, or in `.sandcastle/factory.env` (git-ignored, not secret; see `factory.env.example`). Default: `assignee:@me -label:security`, the tickets assigned to the logged-in `gh` user, except security tickets. An invalid filter stops the loop with a `preflight:` line.

**Grouping.** The filter is not enough: a ticket is also built only when it is grouped to the branch the factory is on. The group is a label `branch:<branch>` (for example `branch:feature/rides`), visible on the ticket, and a ticket carries at most one. `pnpm factory branch <name>` creates the label; `pnpm factory group feature/<name> <ticket numbers>` adds it, and refuses a branch that is not `feature/*` or `security/*`, or a ticket already grouped to another branch. A ready ticket that is ungrouped (every gardener or scheduled-run ticket arrives so), or grouped to another branch, is never started: `status` lists them under "ready for you but not grouped to this branch". Preflight refuses to launch a `feature/*` or `security/*` branch with no grouped ticket, or with a ticket grouped to it and elsewhere too. The security lane groups its tickets the same way, to its `security/<name>` branch.

Agent filters should include `no:assignee`, so a ticket assigned to a person always belongs to that person's factory and two filters never match the same ticket. Example bug agent: `FACTORY_FILTER=label:bug label:P1 no:assignee`.

**Security lane.** Tickets labelled `security` belong to the one security owner named in `factory.settings.json` (`securityOwner`, a login; hand over by changing that line; a missing or invalid value fails `pnpm check:repo`). The default filter leaves them out, so a feature factory never picks them up. The owner runs them between features with `FACTORY_FILTER="assignee:@me label:security"` on a fresh `security/<name>` branch made with `pnpm factory branch --security <name>`, shipped with `ship` and a pull request, then discarded once merged. Preflight refuses a filter that could match `security` tickets on a `feature/*` branch, or non-security tickets on a `security/*` branch. They count against the owner's human limit of 8.

Every ticket a factory files (a follow-up for an unmet criterion, a defect found in review, a human check) is assigned to the developer the factory runs for, so it stays in their queue. Each developer has their own human queue: at most 8 open `ready-for-human` tickets assigned to them (`humanLimit` in `factory/scripts/gardener/plan.mjs`).

## Gardener

A scheduled run (`.github/workflows/gardener.yml`, Mondays, or run it by hand) runs the repo checks (`pnpm check:repo`) and the dead-code report (knip, over `packages/core`, `packages/web`, `api`, `e2e`, `live` and `scripts`), and files one `ready-for-agent` ticket per violation (at most `filedPerRunLimit` in `factory/scripts/gardener/plan.mjs` per run, saying how many findings it left unfiled; the tickets are ungrouped, so no factory starts them until a person groups them), labelled `gardener`; all dead-code findings share one grouped ticket, also labelled `dead-code`. A violation that already has an open ticket gets no second one. A run with no violations opens nothing and says so. Should a violation ever need a human, the run labels it `ready-for-human` only while fewer than 8 are open, and otherwise holds it back and says so.

`pnpm gardener` lists the violations without filing anything; `node factory/scripts/gardener/run.mjs --file-tickets` files them. `pnpm dead-code` lists only the dead-code findings with the fix for each, exits non-zero when there are any, and runs in `pnpm check` and in CI on every pull request, so an unneeded export fails the pull request that adds it. `ignoreExportsUsedInFile` in `knip.json` is `false`: an export used only inside its own file is reported with the fix "remove the export".

To declare an export intentionally public or an entry point once, add it to `knip.json`: a file under `entry`, or `"ignoreIssues": {"<file>": ["exports"]}`. It is then never reported.

## The final check is the CI check

`pnpm ci:all` (`factory/scripts/ci/run.mjs`) runs every check that gates production, from the one list in `factory/scripts/ci/checks.mjs`: type check, lint, unit tests with coverage, build, installable-app check, the whole end-to-end suite, the whole screenshot suite, dependency audit and the secret scan over the full history. The merge step and `verify` run it, and CI's jobs run the same commands (`factory/scripts/ci/checks.test.mjs` fails if the two differ). The secret scan needs `gitleaks` on `PATH` (the Docker image has it; rebuild the image after pulling this change; on the host, `brew install gitleaks`) and a full, not shallow, clone. Preflight reports a missing gitleaks. `verify` runs the scan from the checkout (it needs `.git`, which its `git archive` copy lacks); if gitleaks is only in the Docker image, as in WSL with `pnpm factory verify`, it copies the binary out of the image for that run. The scan uses `.gitleaks.toml`: gitleaks' built-in rules plus a `token-keys` rule for a committed `TOKEN_KEYS=<version>:<44 base64 characters>`; placeholders like `TOKEN_KEYS=1:<base64>` and `process.env.TOKEN_KEYS` do not match. `factory/scripts/ci/secret-scan.test.mjs` (in `pnpm test:factory`) tests the rule in throwaway repos, and skips when gitleaks is absent. `.gitleaksignore` entries still apply.

## Stage gates

After a ticket's review, `factory/.sandcastle/gates.ts` runs each registered stage gate and gives the ticket a verdict. Gates decide only from verifiable facts, never from matching wording in text (check `gate-facts`). The one gate, `red-before-green`, runs every new or changed test file against the code before the change and fails if one passes there; its message names how many files it checked and which passed. A failed ticket goes back to the implementer with the reasons, up to `FACTORY_GATE_RETRIES` times (default 2), then is reported as failed and not merged. Verdicts (`verdict #<ticket> <gate> PASS|FAIL: <reason>`) appear in the loop log and under `verdicts:` in `status`. To add a gate, add a `{ name, check }` object to the `gates` list in `gates.ts`; the loop needs no change.

## Sandbox limit

The loop runs at most `DEFAULT_MAX_SANDBOXES` (`factory/.sandcastle/concurrency.ts`, 4) sandboxes at once, and always fewer than the CPU count Docker reports. Override with `FACTORY_MAX_SANDBOXES` in `.sandcastle/factory.env`. Tickets over the limit wait and start as others finish. `status` shows `sandboxes: N running, M waiting`.

## Spotify song lookup

Set `SPOTIFY_LOOKUP_CLIENT_ID` and `SPOTIFY_LOOKUP_CLIENT_SECRET` in `.sandcastle/factory.env` (git-ignored) to the values of a dedicated Spotify app that can only read the public catalogue. Both reach every sandbox, and an agent runs `node scripts/spotify-lookup.mjs <track id>` to get the track's id and length. With either value missing, no sandbox sees a Spotify variable. Never use a Rider-facing or account app's values.

## Installing the private factory package

Set `FACTORY_READ_TOKEN` in `.sandcastle/.env` (git-ignored) to a classic token with only the `read:packages` scope. Every sandbox then gets it, plus the npm registry auth setting for `npm.pkg.github.com`, so `npm view @johndowen/software-factory` and installs work (the project `.npmrc` names the registry and never holds the token). A checkout that pins no factory package needs no token. One that pins `@johndowen/software-factory` in `package.json` without it stops at preflight with one line naming `FACTORY_READ_TOKEN`. The token is never written to a committed file, the image or a log.

## Smoke check

`factory/.sandcastle/smoke.ts` drives the loop (plan, implement, review, every registered gate, merge) over a fixture ticket with a stub agent, in `pnpm test:factory` (so in `pnpm check` and CI) and in the loop's own preflight (a failure prints `smoke: stage <name> broke: prompt <file>: argument <X> is empty`). A prompt argument left empty or unpassed, or a gate that throws, fails it by name. Run it alone with `pnpm exec tsx factory/.sandcastle/smoke.ts`.

## The final browser suite and the host

On Docker the loop's final browser suite runs each shard inside the sandbox image, so the host needs no Chromium or its system libraries. If every shard fails to launch the browser, the loop stops with a line naming the environment as the cause, runs no fixer agent and does not retry.

## Writing a fake secret in a test

The pre-commit hook (`lefthook.yml`) runs `node factory/scripts/ci/secret-scan.mjs --staged`: the same scan and `.gitleaks.toml` as CI, over the staged changes, so a token-like value is refused (with its file and line) before it enters history. Write a fake secret as a clearly fake, low-entropy placeholder (`"fake-token"`, `TOKEN_KEYS=1:<base64>`) or build it when the test runs (`randomBytes(32).toString("base64")`). Never type a realistic key next to a key-like name, and never add a `.gitleaksignore` entry or a rule for it.

## The factory starts the next branch itself

`pnpm factory next` is what runs when a branch has shipped and the factory is idle. It finds the `feature/*` branch whose grouped tickets are `ready-for-agent`, unblocked and not `security`, picks by priority (P0 first to P3), creates its worktree with `branch` and runs `launch` there. It does nothing while a loop runs, never starts `main` or a security lane, and ends with one log line when nothing is ready. After three failed starts in a row it stops and notifies the owner once (`pnpm factory next --reset` clears the count).

**Daily cap.** `FACTORY_DAILY_OUTPUT_TOKENS` (in `.sandcastle/factory.env`; default 5000000) caps output tokens per day, read from `~/factory-usage.json`. At the cap no new branch starts and the owner is notified once that day. Logic in `factory/scripts/factory/next.mjs`, tests in `next.test.mjs`.

## The factory log

One log, `~/factory.log` (`FACTORY_LOG` overrides), append only; every line is `<time> <type> <step> <#ticket> [kind] <text>`. Types: `start` (the loop writes one for every step before it launches it, so a step that never begins still shows), `progress` and `output` (anything else). A **progress line** is a `progress` line with a kind: `command` (a command result), `commit`, `test` (a test or gate result) or `end` (the outcome of a step). `pnpm factory logs` prints it, `pnpm factory logs --follow` follows it, and `status` reports the age of the newest progress line. Code in `factory/.sandcastle/factoryLog.ts` and `factory/scripts/factory/factorylog.mjs`.

## Watchdog

The loop stops any step that goes quiet or runs too long. Only progress lines in the factory log reset a step's silence timer; printed text does not. A stopped step has its sandbox removed and is retried once; a second stop fails only that ticket with one log line. Each stop, restart and kill is written to the log with its reason. Gates and the red-before-green test run are steps too.

Defaults in seconds, set by `FACTORY_SILENCE_SECONDS_<STEP>` and `FACTORY_MAX_SECONDS_<STEP>` (for example `FACTORY_SILENCE_SECONDS_IMPLEMENTER`, `FACTORY_MAX_SECONDS_RED_TEST`; STEP is PLANNER, IMPLEMENTER, REVIEWER, MERGER, GATES or RED_TEST):

| step                | silence | maximum |
| ------------------- | ------- | ------- |
| planner             | 600     | 1800    |
| implementer         | 900     | 10800   |
| reviewer            | 900     | 3600    |
| merger              | 2400    | 7200    |
| gates               | 600     | 1800    |
| red test (per file) | 600     | 900     |

## Host keeper

A systemd user unit (`factory-supervisor.service`) restarts the supervisor when it exits or stops reporting, and replaces the `@reboot` cron entry.

- Install: `pnpm factory launch --install-keeper` (safe to repeat; it leaves one unit and removes the old cron entry).
- Check: `systemctl --user status factory-supervisor.service`.
- Remove: `pnpm factory launch --remove-keeper`.

The supervisor reports to systemd (`WatchdogSec=600`) while the log makes progress, and stops when the watchdog finds a stuck step it cannot clear. Under WSL2 a restart needs one manual check: enable systemd in `/etc/wsl.conf`, run `wsl --shutdown`, then confirm the unit is active after the distro starts.

## What lives in Port

Port's set-up for the factory lives in `port/`: `ticketResolution.json` (the blueprint, adopted from the one already in Port), `scorecard.json` (repository health) and `checks.json` (limits for the scheduled check). Change a file there and merge to `main`; the `Port apply` workflow runs `factory/scripts/port/apply.mjs`, which changes only what differs and deletes no entity. The `Port factory check` workflow runs every 15 minutes and fails when a factory's heartbeat is older than three intervals, its last progress is past its limit, or it was requested and never registered. Both read `PORT_CLIENT_ID` and `PORT_CLIENT_SECRET` from repo secrets and stop with a message naming the missing one. Never put the values in the repo or in output. To read an apply failure, find the line `Port <method> <path> failed with status <code>: <reason>` in the `Port apply` run log: the text after the code is Port's own reason (credentials show as `[redacted]`), and the run exits non-zero. A 422 usually means a value is not on a closed list in the blueprint or a field is wrong; `stage` and `status` carry lists in `port/ticketResolution.json` that must include every value `factory/.sandcastle/portReporter.ts` and `main.ts` send (a test checks this). To run the apply by hand, export `PORT_CLIENT_ID` and `PORT_CLIENT_SECRET` (never print them) and run `node factory/scripts/port/apply.mjs` from the repo root; running it again changes nothing.

## What the factory sends to Port

Put `PORT_CLIENT_ID` and `PORT_CLIENT_SECRET` in `.sandcastle/.env` (the copy preflight reads, a link included); every launch, restart and resume picks them up, and a value already in the environment wins. When they are set, each factory sends records to the `ticketResolution` blueprint from `factory/.sandcastle/portReporter.ts`. Without them it logs one line at start, sends nothing, and `status` says sending is off. A Port outage, bad credential or timeout is logged once and never fails or delays a ticket. Fields are allow-listed in code; ticket bodies, Rider data, tokens and secrets are never sent.

Factory record (`factory-<id>`), written at start, every 300 seconds (`HEARTBEAT_SECONDS`) and when the factory stops cleanly: `factory_id` (which factory), `machine` (where it runs), `branch` (the feature it builds), `status` (running or stopped), `stage` and `ticket_number` (what it is doing now), `started_at`, `finished_at`, `last_heartbeat` (is it alive) `last_progress_time` (is it stuck) and `build_log_url` (where to read the factory log, allowed but not yet sent).

Ticket record (`ticket-<number>-<factory id>`), written when a ticket ends: the title (`#number title`), `ticket_number`, `branch`, `status` (`Resolved` when it merged, `Failed` when it did not; a factory record never uses either, so counts of them count tickets only), `stage` (last stage reached), `attempt_count` and `gate_retries` and `first_pass` (first-pass rate), `failed_gates` (which gate fails most), `agent_runs`, `input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_write_tokens` and `cost_usd` (cost, summed from the agent run records, see below), `duration_minutes`, `started_at`, `finished_at`, `factory_id`, and the `pull_request` relation when known.

## What counts as a failure

What counts as a failure: a failing production health check (the live site does not answer successfully within the time limit, or does not serve the deployed commit), or a `fix` pull request merged within 24 hours of a production deploy with a green PR check (a change failure for that deploy, with no incident and no effect on time to restore). A failed "CI and deploy" run is not a failure: a red run never deploys, so production is unaffected and it is rework.

Incidents are recorded as GitHub issues labelled `incident` (never `ready-for-agent`), assigned to the repository owner, through `factory/scripts/port/incidents-cli.mjs`, using only the workflow token and the public site address (no Port credential). The health check is the smoke check's own check. It runs after each deploy (the smoke job of `.github/workflows/ci.yml`) and on a schedule (`.github/workflows/incidents.yml`, every `HEALTH_CHECK_INTERVAL_MINUTES` minutes). The first failing check opens one incident that records the live commit; the first passing check after it adds a comment with the minutes from the first failure to that pass (the time to restore) and closes it. A change failure from a late `fix` pull request is a `change-failure` label and a comment on that pull request.

## Where each check runs

| Check                                                                                                 | Pre-commit | Merger | Final browser suite | CI                      |
| ----------------------------------------------------------------------------------------------------- | ---------- | ------ | ------------------- | ----------------------- |
| `pnpm check:repo` and `pnpm test:factory` (the repo's guardrails and the factory's tests)             | yes        | yes    | no                  | yes, job "Repo checks"  |
| The CI check list in `factory/scripts/ci/checks.mjs` (type check, lint, tests, build, audit, secrets) | no         | yes    | no                  | yes, the deploy gate    |
| The whole browser suite (`pnpm test:e2e`)                                                             | no         | yes    | yes, in the image   | yes, the browser shards |

The loop no longer runs the CI check list on the host after the final browser suite: those checks ran in the merger and run again in the pull request's CI, and `pnpm verify:pwa` and `pnpm shots` need a browser the host may lack. "Repo checks" is not part of the deploy gate, so a failure in factory-only code or a repo rule never blocks a production deploy.

## Agent run records

Every agent run (planner, implementer, reviewer, merger, browser-suite fixer) appends one line to `~/factory-runs.jsonl` (`FACTORY_AGENT_RUNS` overrides): ticket (or null), role, attempt, input, output, cache read and cache write tokens summed from the agent's own session file, cost in USD (tokens times the per-model rate in `factory/.sandcastle/agentRuns.ts`), duration, outcome. A run that fails, times out or hits the usage limit is recorded with what its session spent. No Rider data and no secrets are in a record. `pnpm factory status` and the end-of-run summary print the totals per ticket, per role, and per no-ticket role; the Port ticket record reads the same totals.

## File classes

Every file in a factory area is factory (moves to the factory repository), project (stays with the app) or split (needs dividing first). The classification lives in `scripts/factory/manifest.json`; `pnpm check:repo` keeps it true.

<!-- factory-manifest:start -->
#### factory (220)

| File                                                                        | Reason                                                                   |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `.github/triage/PROMPT.md`                                                  | factory process only                                                     |
| `.github/workflows/factory-ci.yml`                                          | factory process only                                                     |
| `.github/workflows/factory-gardener.yml`                                    | factory process only                                                     |
| `.github/workflows/factory-pr-body.yml`                                     | factory process only                                                     |
| `.github/workflows/factory-publish.yml`                                     | factory process only                                                     |
| `.github/workflows/factory-smoke.yml`                                       | factory process only                                                     |
| `.sandcastle/main.ts`                                                       | factory process only                                                     |
| `factory/.sandcastle/.env.example`                                          | factory process only                                                     |
| `factory/.sandcastle/agentRuns.ts`                                          | factory process only                                                     |
| `factory/.sandcastle/branchPullRequest.test.ts`                             | factory process only                                                     |
| `factory/.sandcastle/branchPullRequest.ts`                                  | factory process only                                                     |
| `factory/.sandcastle/browserSuite.test.ts`                                  | factory process only                                                     |
| `factory/.sandcastle/browserSuite.ts`                                       | factory process only                                                     |
| `factory/.sandcastle/concurrency.test.ts`                                   | factory process only                                                     |
| `factory/.sandcastle/concurrency.ts`                                        | factory process only                                                     |
| `factory/.sandcastle/factoryLog.test.ts`                                    | factory process only                                                     |
| `factory/.sandcastle/factoryLog.ts`                                         | factory process only                                                     |
| `factory/.sandcastle/factoryPackage.test.ts`                                | factory process only                                                     |
| `factory/.sandcastle/factoryPackage.ts`                                     | factory process only                                                     |
| `factory/.sandcastle/factorySetting.ts`                                     | factory process only                                                     |
| `factory/.sandcastle/fixtureProject.test.ts`                                | factory process only                                                     |
| `factory/.sandcastle/gates.ts`                                              | factory process only                                                     |
| `factory/.sandcastle/group.ts`                                              | factory process only                                                     |
| `factory/.sandcastle/grouping.test.ts`                                      | factory process only                                                     |
| `factory/.sandcastle/grouping.ts`                                           | factory process only                                                     |
| `factory/.sandcastle/image/agent.Dockerfile`                                | factory process only                                                     |
| `factory/.sandcastle/image/base.Dockerfile`                                 | factory process only                                                     |
| `factory/.sandcastle/image/compose.mjs`                                     | factory process only                                                     |
| `factory/.sandcastle/image/compose.test.mjs`                                | factory process only                                                     |
| `factory/.sandcastle/image/stacks/node.Dockerfile`                          | factory process only                                                     |
| `factory/.sandcastle/keeper.test.ts`                                        | factory process only                                                     |
| `factory/.sandcastle/keeper.ts`                                             | factory process only                                                     |
| `factory/.sandcastle/loop.test.ts`                                          | factory process only                                                     |
| `factory/.sandcastle/loop.ts`                                               | factory process only                                                     |
| `factory/.sandcastle/notify.test.ts`                                        | factory process only                                                     |
| `factory/.sandcastle/notify.ts`                                             | factory process only                                                     |
| `factory/.sandcastle/outcome.test.ts`                                       | factory process only                                                     |
| `factory/.sandcastle/outcome.ts`                                            | factory process only                                                     |
| `factory/.sandcastle/portEnv.test.ts`                                       | factory process only                                                     |
| `factory/.sandcastle/portEnv.ts`                                            | factory process only                                                     |
| `factory/.sandcastle/portReporter.ts`                                       | factory process only                                                     |
| `factory/.sandcastle/preflight.test.ts`                                     | factory process only                                                     |
| `factory/.sandcastle/preflight.ts`                                          | factory process only                                                     |
| `factory/.sandcastle/projectFiles.test.ts`                                  | factory process only                                                     |
| `factory/.sandcastle/projectHooks.ts`                                       | factory process only                                                     |
| `factory/.sandcastle/prompts/browser-fix.md`                                | factory process only                                                     |
| `factory/.sandcastle/prompts/implement.md`                                  | factory process only                                                     |
| `factory/.sandcastle/prompts/merge.md`                                      | factory process only                                                     |
| `factory/.sandcastle/prompts/plan.md`                                       | factory process only                                                     |
| `factory/.sandcastle/prompts/review.md`                                     | factory process only                                                     |
| `factory/.sandcastle/promptSlots.ts`                                        | factory process only                                                     |
| `factory/.sandcastle/prWatch.test.ts`                                       | factory process only                                                     |
| `factory/.sandcastle/prWatch.ts`                                            | factory process only                                                     |
| `factory/.sandcastle/ready-issues.sh`                                       | factory process only                                                     |
| `factory/.sandcastle/ready-issues.ts`                                       | factory process only                                                     |
| `factory/.sandcastle/readyFilter.test.ts`                                   | factory process only                                                     |
| `factory/.sandcastle/readyFilter.ts`                                        | factory process only                                                     |
| `factory/.sandcastle/sandbox-kind.ts`                                       | factory process only                                                     |
| `factory/.sandcastle/sandbox.test.ts`                                       | factory process only                                                     |
| `factory/.sandcastle/sandbox.ts`                                            | factory process only                                                     |
| `factory/.sandcastle/secretScan.test.ts`                                    | factory process only                                                     |
| `factory/.sandcastle/secretScan.ts`                                         | factory process only                                                     |
| `factory/.sandcastle/shipDecision.test.ts`                                  | factory process only                                                     |
| `factory/.sandcastle/shipDecision.ts`                                       | factory process only                                                     |
| `factory/.sandcastle/smoke.test.ts`                                         | factory process only                                                     |
| `factory/.sandcastle/smoke.ts`                                              | factory process only                                                     |
| `factory/.sandcastle/supervise.ts`                                          | factory process only                                                     |
| `factory/.sandcastle/supervisor.test.ts`                                    | factory process only                                                     |
| `factory/.sandcastle/supervisor.ts`                                         | factory process only                                                     |
| `factory/.sandcastle/trackedFiles.test.ts`                                  | factory process only                                                     |
| `factory/.sandcastle/trackedFiles.ts`                                       | factory process only                                                     |
| `factory/.sandcastle/usageLimit.test.ts`                                    | factory process only                                                     |
| `factory/.sandcastle/usageLimit.ts`                                         | factory process only                                                     |
| `factory/.sandcastle/watchdog.test.ts`                                      | factory process only                                                     |
| `factory/.sandcastle/watchdog.ts`                                           | factory process only                                                     |
| `factory/fixture-project/.github/workflows/ci.yml`                          | fixture project the factory's own tests run against; shipped in the tree |
| `factory/fixture-project/.github/workflows/deploy.yml`                      | fixture project the factory's own tests run against; shipped in the tree |
| `factory/fixture-project/.github/workflows/incidents.yml`                   | fixture project the factory's own tests run against; shipped in the tree |
| `factory/fixture-project/.github/workflows/pr-body.yml`                     | fixture project the factory's own tests run against; shipped in the tree |
| `factory/fixture-project/.gitleaks.toml`                                    | fixture project the factory's own tests run against; shipped in the tree |
| `factory/fixture-project/.sandcastle/project/Dockerfile`                    | fixture project the factory's own tests run against; shipped in the tree |
| `factory/fixture-project/.sandcastle/project/prompts/review/look_at_app.md` | fixture project the factory's own tests run against; shipped in the tree |
| `factory/fixture-project/CLAUDE.md`                                         | fixture project the factory's own tests run against; shipped in the tree |
| `factory/fixture-project/factory.settings.json`                             | fixture project the factory's own tests run against; shipped in the tree |
| `factory/fixture-project/gitignore`                                         | fixture project the factory's own tests run against; shipped in the tree |
| `factory/fixture-project/package.json`                                      | fixture project the factory's own tests run against; shipped in the tree |
| `factory/fixture-project/scripts/factory/manifest.json`                     | fixture project the factory's own tests run against; shipped in the tree |
| `factory/OWNER_RULES.md`                                                    | factory process only                                                     |
| `factory/scripts/checks/boundaryRules.mjs`                                  | factory process only                                                     |
| `factory/scripts/checks/boundaryRules.test.mjs`                             | factory process only                                                     |
| `factory/scripts/checks/callPaths.mjs`                                      | factory process only                                                     |
| `factory/scripts/checks/callPaths.test.mjs`                                 | factory process only                                                     |
| `factory/scripts/checks/checks.test.mjs`                                    | factory process only                                                     |
| `factory/scripts/checks/comments.mjs`                                       | factory process only                                                     |
| `factory/scripts/checks/factoryLayer.mjs`                                   | factory process only                                                     |
| `factory/scripts/checks/factoryManifest.mjs`                                | factory process only                                                     |
| `factory/scripts/checks/factoryManifest.test.mjs`                           | factory process only                                                     |
| `factory/scripts/checks/factoryPaths.mjs`                                   | factory process only                                                     |
| `factory/scripts/checks/factoryPaths.test.mjs`                              | factory process only                                                     |
| `factory/scripts/checks/factoryRules.mjs`                                   | factory process only                                                     |
| `factory/scripts/checks/factoryRules.test.mjs`                              | factory process only                                                     |
| `factory/scripts/checks/footprint.mjs`                                      | factory process only                                                     |
| `factory/scripts/checks/footprint.test.mjs`                                 | factory process only                                                     |
| `factory/scripts/checks/gateRules.mjs`                                      | factory process only                                                     |
| `factory/scripts/checks/guardrails.json`                                    | factory process only                                                     |
| `factory/scripts/checks/guardrails.mjs`                                     | factory process only                                                     |
| `factory/scripts/checks/neutralTest.mjs`                                    | factory process only                                                     |
| `factory/scripts/checks/notifyRules.mjs`                                    | factory process only                                                     |
| `factory/scripts/checks/notifyRules.test.mjs`                               | factory process only                                                     |
| `factory/scripts/checks/outcomeRules.mjs`                                   | factory process only                                                     |
| `factory/scripts/checks/outcomeRules.test.mjs`                              | factory process only                                                     |
| `factory/scripts/checks/ownerLogin.mjs`                                     | factory process only                                                     |
| `factory/scripts/checks/ownerLogin.test.mjs`                                | factory process only                                                     |
| `factory/scripts/checks/ownerRules.mjs`                                     | factory process only                                                     |
| `factory/scripts/checks/platforms.mjs`                                      | factory process only                                                     |
| `factory/scripts/checks/platforms.test.mjs`                                 | factory process only                                                     |
| `factory/scripts/checks/pushRules.mjs`                                      | factory process only                                                     |
| `factory/scripts/checks/pushRules.test.mjs`                                 | factory process only                                                     |
| `factory/scripts/checks/references.mjs`                                     | factory process only                                                     |
| `factory/scripts/checks/rehearsalCheck.mjs`                                 | factory process only                                                     |
| `factory/scripts/checks/rehearsalCheck.test.mjs`                            | factory process only                                                     |
| `factory/scripts/checks/requiredChecks.mjs`                                 | factory process only                                                     |
| `factory/scripts/checks/requiredChecks.test.mjs`                            | factory process only                                                     |
| `factory/scripts/checks/run.mjs`                                            | factory process only                                                     |
| `factory/scripts/checks/runner.mjs`                                         | factory process only                                                     |
| `factory/scripts/checks/runner.test.mjs`                                    | factory process only                                                     |
| `factory/scripts/checks/secretRules.mjs`                                    | factory process only                                                     |
| `factory/scripts/checks/secretRules.test.mjs`                               | factory process only                                                     |
| `factory/scripts/checks/unsafe.mjs`                                         | factory process only                                                     |
| `factory/scripts/ci/audit.mjs`                                              | factory process only                                                     |
| `factory/scripts/ci/audit.test.mjs`                                         | factory process only                                                     |
| `factory/scripts/ci/checks.mjs`                                             | factory process only                                                     |
| `factory/scripts/ci/checks.test.mjs`                                        | factory process only                                                     |
| `factory/scripts/ci/config.mjs`                                             | factory process only                                                     |
| `factory/scripts/ci/coverage-summary.mjs`                                   | factory process only                                                     |
| `factory/scripts/ci/door.mjs`                                               | factory process only                                                     |
| `factory/scripts/ci/door.test.mjs`                                          | factory process only                                                     |
| `factory/scripts/ci/fixtures/other-project/factory.settings.json`           | factory process only                                                     |
| `factory/scripts/ci/pr-body.mjs`                                            | factory process only                                                     |
| `factory/scripts/ci/precommit.mjs`                                          | factory process only                                                     |
| `factory/scripts/ci/reusableWorkflows.test.mjs`                             | factory process only                                                     |
| `factory/scripts/ci/run.mjs`                                                | factory process only                                                     |
| `factory/scripts/ci/scope.mjs`                                              | factory process only                                                     |
| `factory/scripts/ci/scope.test.mjs`                                         | factory process only                                                     |
| `factory/scripts/ci/secret-scan.mjs`                                        | factory process only                                                     |
| `factory/scripts/ci/secret-scan.test.mjs`                                   | factory process only                                                     |
| `factory/scripts/ci/smoke-check.mjs`                                        | factory process only                                                     |
| `factory/scripts/ci/smoke-check.test.mjs`                                   | factory process only                                                     |
| `factory/scripts/ci/standaloneWorkflows.test.mjs`                           | factory process only                                                     |
| `factory/scripts/ci/upgrade.mjs`                                            | factory process only                                                     |
| `factory/scripts/ci/upgrade.test.mjs`                                       | factory process only                                                     |
| `factory/scripts/ci/workflowText.mjs`                                       | factory process only                                                     |
| `factory/scripts/config/fixtures/npm-project/factory.settings.json`         | factory process only                                                     |
| `factory/scripts/config/fixtures/npm-project/package.json`                  | factory process only                                                     |
| `factory/scripts/config/fixtures/python-project/factory.settings.json`      | factory process only                                                     |
| `factory/scripts/config/projectConfig.mjs`                                  | factory process only                                                     |
| `factory/scripts/config/projectConfig.test.mjs`                             | factory process only                                                     |
| `factory/scripts/config/startup.mjs`                                        | factory process only                                                     |
| `factory/scripts/config/startup.test.mjs`                                   | factory process only                                                     |
| `factory/scripts/dead-code/findings.mjs`                                    | factory process only                                                     |
| `factory/scripts/dead-code/findings.test.mjs`                               | factory process only                                                     |
| `factory/scripts/dead-code/fixtures.test.mjs`                               | factory process only                                                     |
| `factory/scripts/dead-code/knip.mjs`                                        | factory process only                                                     |
| `factory/scripts/dead-code/report.mjs`                                      | factory process only                                                     |
| `factory/scripts/factory/branch.mjs`                                        | factory process only                                                     |
| `factory/scripts/factory/doctor.mjs`                                        | factory process only                                                     |
| `factory/scripts/factory/factory.mjs`                                       | factory process only                                                     |
| `factory/scripts/factory/factorylog.mjs`                                    | factory process only                                                     |
| `factory/scripts/factory/factorylog.test.mjs`                               | factory process only                                                     |
| `factory/scripts/factory/group.mjs`                                         | factory process only                                                     |
| `factory/scripts/factory/install-deps.mjs`                                  | factory process only                                                     |
| `factory/scripts/factory/install-deps.test.mjs`                             | factory process only                                                     |
| `factory/scripts/factory/install-supervision.test.mjs`                      | factory process only                                                     |
| `factory/scripts/factory/keeper.mjs`                                        | factory process only                                                     |
| `factory/scripts/factory/keeper.test.mjs`                                   | factory process only                                                     |
| `factory/scripts/factory/launch.mjs`                                        | factory process only                                                     |
| `factory/scripts/factory/lib.mjs`                                           | factory process only                                                     |
| `factory/scripts/factory/link-settings.mjs`                                 | factory process only                                                     |
| `factory/scripts/factory/link-settings.test.mjs`                            | factory process only                                                     |
| `factory/scripts/factory/logs.mjs`                                          | factory process only                                                     |
| `factory/scripts/factory/next.mjs`                                          | factory process only                                                     |
| `factory/scripts/factory/next.test.mjs`                                     | factory process only                                                     |
| `factory/scripts/factory/rehearse.mjs`                                      | factory process only                                                     |
| `factory/scripts/factory/report.mjs`                                        | factory process only                                                     |
| `factory/scripts/factory/settings.mjs`                                      | factory process only                                                     |
| `factory/scripts/factory/settings.test.mjs`                                 | factory process only                                                     |
| `factory/scripts/factory/ship.mjs`                                          | factory process only                                                     |
| `factory/scripts/factory/ship.test.mjs`                                     | factory process only                                                     |
| `factory/scripts/factory/status.mjs`                                        | factory process only                                                     |
| `factory/scripts/factory/stop.mjs`                                          | factory process only                                                     |
| `factory/scripts/factory/stream-run.mjs`                                    | factory process only                                                     |
| `factory/scripts/factory/stream-run.test.mjs`                               | factory process only                                                     |
| `factory/scripts/factory/sync.mjs`                                          | factory process only                                                     |
| `factory/scripts/factory/tree-test.mjs`                                     | factory process only                                                     |
| `factory/scripts/factory/tree-test.test.mjs`                                | factory process only                                                     |
| `factory/scripts/factory/verdict.mjs`                                       | factory process only                                                     |
| `factory/scripts/factory/verdict.test.mjs`                                  | factory process only                                                     |
| `factory/scripts/factory/verify-export.mjs`                                 | factory process only                                                     |
| `factory/scripts/factory/verify-export.test.mjs`                            | factory process only                                                     |
| `factory/scripts/factory/verify.mjs`                                        | factory process only                                                     |
| `factory/scripts/gardener/plan.mjs`                                         | factory process only                                                     |
| `factory/scripts/gardener/plan.test.mjs`                                    | factory process only                                                     |
| `factory/scripts/gardener/run.mjs`                                          | factory process only                                                     |
| `factory/scripts/packageRoot.mjs`                                           | factory process only                                                     |
| `factory/scripts/packageRoot.test.mjs`                                      | factory process only                                                     |
| `factory/scripts/port/apply.mjs`                                            | factory process only                                                     |
| `factory/scripts/port/client.mjs`                                           | factory process only                                                     |
| `factory/scripts/port/dir.mjs`                                              | factory process only                                                     |
| `factory/scripts/port/drift.mjs`                                            | factory process only                                                     |
| `factory/scripts/port/export.mjs`                                           | factory process only                                                     |
| `factory/scripts/port/incidents-cli.mjs`                                    | factory process only                                                     |
| `factory/scripts/port/incidents.mjs`                                        | factory process only                                                     |
| `factory/scripts/port/incidents.test.mjs`                                   | factory process only                                                     |
| `factory/scripts/port/liveTicketResolution.fixture.json`                    | factory process only                                                     |
| `factory/scripts/port/stale.mjs`                                            | factory process only                                                     |
| `factory/scripts/port/teardown.mjs`                                         | factory process only                                                     |
| `factory/scripts/publish/publish.mjs`                                       | factory process only                                                     |
| `factory/scripts/publish/publish.test.mjs`                                  | factory process only                                                     |
| `lefthook.yml`                                                              | factory process only                                                     |
| `patches/@ai-hero__sandcastle@0.14.0.patch`                                 | factory process only                                                     |

#### project (177)

| File                                                      | Reason                                                                                               |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `.github/dependabot.yml`                                  | belongs to the app's own product and delivery                                                        |
| `.github/ISSUE_TEMPLATE/idea.yml`                         | belongs to the app's own product and delivery                                                        |
| `.github/workflows/ci.yml`                                | this project's own caller of the reusable factory workflows                                          |
| `.github/workflows/deploy.yml`                            | belongs to the app's own product and delivery                                                        |
| `.github/workflows/gardener.yml`                          | this project's own caller of the reusable factory workflows                                          |
| `.github/workflows/port-apply.yml`                        | belongs to the app's own product and delivery                                                        |
| `.github/workflows/port-check.yml`                        | belongs to the app's own product and delivery                                                        |
| `.github/workflows/port-drift.yml`                        | belongs to the app's own product and delivery                                                        |
| `.github/workflows/pr-body.yml`                           | this project's own caller of the reusable factory workflows                                          |
| `.github/workflows/triage-idea.yml`                       | this project's own caller of the reusable factory workflows                                          |
| `.gitleaksignore`                                         | this project's own record of fixtures in its history; the factory tree generates its own             |
| `.sandcastle/fixtures/rendered/browser-fix-prompt.md`     | belongs to the app's own product and delivery                                                        |
| `.sandcastle/fixtures/rendered/implement-prompt.md`       | belongs to the app's own product and delivery                                                        |
| `.sandcastle/fixtures/rendered/merge-prompt.md`           | belongs to the app's own product and delivery                                                        |
| `.sandcastle/fixtures/rendered/plan-prompt.md`            | belongs to the app's own product and delivery                                                        |
| `.sandcastle/fixtures/rendered/review-prompt.md`          | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/Dockerfile`                          | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/hooks.ts`                            | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/prompts/browser-fix/rerun.md`        | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/prompts/implement/feedback_loops.md` | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/prompts/implement/lifecycle.md`      | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/prompts/implement/look.md`           | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/prompts/implement/reading.md`        | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/prompts/implement/traceability.md`   | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/prompts/merge/browser_tests.md`      | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/prompts/merge/layout_note.md`        | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/prompts/merge/visible_change.md`     | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/prompts/plan/clash_rules.md`         | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/prompts/review/look_at_app.md`       | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/prompts/review/standards.md`         | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/spotifyEnv.test.ts`                  | belongs to the app's own product and delivery                                                        |
| `.sandcastle/project/spotifyEnv.ts`                       | belongs to the app's own product and delivery                                                        |
| `.sandcastle/UX_STANDARD.md`                              | belongs to the app's own product and delivery                                                        |
| `port/blueprints/deployment.json`                         | belongs to the app's own product and delivery                                                        |
| `port/blueprints/githubIssue.json`                        | belongs to the app's own product and delivery                                                        |
| `port/blueprints/githubPullRequest.json`                  | belongs to the app's own product and delivery                                                        |
| `port/blueprints/githubWorkflowRun.json`                  | belongs to the app's own product and delivery                                                        |
| `port/blueprints/service.json`                            | belongs to the app's own product and delivery                                                        |
| `port/checks.json`                                        | belongs to the app's own product and delivery                                                        |
| `port/integrations/github-ocean.json`                     | belongs to the app's own product and delivery                                                        |
| `port/pages/factory_control_room.json`                    | belongs to the app's own product and delivery                                                        |
| `port/scorecard.json`                                     | belongs to the app's own product and delivery                                                        |
| `port/scorecards/dora_deploy_freq.json`                   | belongs to the app's own product and delivery                                                        |
| `port/scorecards/dora_lead_time.json`                     | belongs to the app's own product and delivery                                                        |
| `port/ticketResolution.json`                              | belongs to the app's own product and delivery                                                        |
| `scripts/apple-music-match.mjs`                           | belongs to the app's own product and delivery                                                        |
| `scripts/apple-music-match.test.mjs`                      | belongs to the app's own product and delivery                                                        |
| `scripts/apple-music-token.mjs`                           | belongs to the app's own product and delivery                                                        |
| `scripts/apple-music-token.test.mjs`                      | belongs to the app's own product and delivery                                                        |
| `scripts/check-playwright-version.mjs`                    | belongs to the app's own product and delivery                                                        |
| `scripts/checks/appChecks.test.mjs`                       | moved out of the factory: names this app's structure, data or vendors (#853)                         |
| `scripts/checks/coreBoundaries.mjs`                       | moved out of the factory: names this app's structure, data or vendors (#853)                         |
| `scripts/checks/factoryBoundary.test.mjs`                 | moved out of the factory: tests this app's own files, so it cannot run in the standalone tree (#860) |
| `scripts/checks/factoryRepo.test.mjs`                     | moved out of the factory: tests this app's own files, so it cannot run in the standalone tree (#860) |
| `scripts/checks/fixtures/rules-before-split.json`         | belongs to the app's own product and delivery                                                        |
| `scripts/checks/footprintRepo.test.mjs`                   | moved out of the factory: tests this app's own files, so it cannot run in the standalone tree (#860) |
| `scripts/checks/glossary-baseline.txt`                    | belongs to the app's own product and delivery                                                        |
| `scripts/checks/glossaryChecks.mjs`                       | moved out of the factory: names this app's structure, data or vendors (#853)                         |
| `scripts/checks/ownerRules.test.mjs`                      | moved out of the factory: names this app's structure, data or vendors (#853)                         |
| `scripts/checks/projectLayer.mjs`                         | belongs to the app's own product and delivery                                                        |
| `scripts/checks/projectLayer.test.mjs`                    | tests this app's own project layer and config (#853)                                                 |
| `scripts/checks/securityOwner.test.mjs`                   | belongs to the app's own product and delivery                                                        |
| `scripts/checks/storageRules.mjs`                         | moved out of the factory: names this app's storage keys (#853)                                       |
| `scripts/checks/storageRules.test.mjs`                    | moved out of the factory: names this app's storage keys (#853)                                       |
| `scripts/checks/unsafe-baseline.txt`                      | moved out of the factory: names this app's structure, data or vendors (#853)                         |
| `scripts/ci/appWorkflows.test.mjs`                        | moved out of the factory: tests this app's own files, so it cannot run in the standalone tree (#860) |
| `scripts/ci/audit-exceptions.json`                        | moved out of the factory: names this app's structure, data or vendors (#853)                         |
| `scripts/ci/auditExceptions.test.mjs`                     | moved out of the factory: names this app's structure, data or vendors (#853)                         |
| `scripts/ci/deadCodeRepo.test.mjs`                        | moved out of the factory: tests this app's own files, so it cannot run in the standalone tree (#860) |
| `scripts/ci/door.project.test.mjs`                        | moved out of the factory: tests this app's own data, vendors or wiring (#853)                        |
| `scripts/ci/knipConfig.test.mjs`                          | moved out of the factory: tests this app's own dead-code folders (#853)                              |
| `scripts/ci/liveCheckRemoved.test.mjs`                    | moved out of the factory: tests this app's own data, vendors or wiring (#853)                        |
| `scripts/ci/pinnedFactory.test.mjs`                       | tests this app's own pin of the factory package (#877)                                               |
| `scripts/ci/pipeline.test.mjs`                            | moved out of the factory: tests this app's own files, so it cannot run in the standalone tree (#860) |
| `scripts/ci/repoChecks.test.mjs`                          | moved out of the factory: tests this app's own files, so it cannot run in the standalone tree (#860) |
| `scripts/ci/secretConfig.test.mjs`                        | moved out of the factory: tests this app's own files, so it cannot run in the standalone tree (#860) |
| `scripts/coach-clips/generate.mjs`                        | belongs to the app's own product and delivery                                                        |
| `scripts/coach-clips/generate.test.mjs`                   | belongs to the app's own product and delivery                                                        |
| `scripts/conformance/builtPackage.test.mjs`               | conformance of the extraction spec belongs to the project that extracts the factory (#857)           |
| `scripts/conformance/conformance.mjs`                     | conformance of the extraction spec belongs to the project that extracts the factory (#857)           |
| `scripts/conformance/conformance.test.mjs`                | conformance of the extraction spec belongs to the project that extracts the factory (#857)           |
| `scripts/conformance/matrix.json`                         | conformance of the extraction spec belongs to the project that extracts the factory (#857)           |
| `scripts/dead-code.mjs`                                   | this app's own knip run, because the package report looks for knip inside the package (#877)         |
| `scripts/dev-lan.mjs`                                     | belongs to the app's own product and delivery                                                        |
| `scripts/factory/appConfig.test.mjs`                      | moved out of the factory: tests this app's own files, so it cannot run in the standalone tree (#860) |
| `scripts/factory/readmeDocs.test.mjs`                     | moved out of the factory: tests this app's own files, so it cannot run in the standalone tree (#860) |
| `scripts/factory/rehearse.test.mjs`                       | moved out of the factory: tests this app's own files, so it cannot run in the standalone tree (#860) |
| `scripts/factory/relocated.test.mjs`                      | belongs to the app's own product and delivery                                                        |
| `scripts/m.tmp`                                           | belongs to the app's own product and delivery                                                        |
| `scripts/port/port.test.mjs`                              | moved out of the factory: tests this app's own data, vendors or wiring (#853)                        |
| `scripts/shots.mjs`                                       | belongs to the app's own product and delivery                                                        |
| `scripts/shots/bluetooth.mjs`                             | belongs to the app's own product and delivery                                                        |
| `scripts/shots/fakeBluetooth.mjs`                         | belongs to the app's own product and delivery                                                        |
| `scripts/shots/fixture.json`                              | belongs to the app's own product and delivery                                                        |
| `scripts/shots/README.md`                                 | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/account-signed-in.json`          | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/account-signed-out.json`         | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/account-sync-status.json`        | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/account.json`                    | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/bluetooth-not-responding.json`   | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/bluetooth-strap.json`            | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/calendar-no-ftp.json`            | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/calendar-ride-menu-delete.json`  | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/calendar-ride-menu.json`         | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/calendar-sync-no-ftp.json`       | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/calendar-sync-range.json`        | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/calendar-synced-indoor.json`     | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/calendar.json`                   | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/catalogue.json`                  | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/coach-log.json`                  | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/crash.json`                      | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/devices-remote.json`             | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/devices-tab.json`                | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/energy-unit.json`                | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/fake-ride-drop.json`             | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/first-screen.json`               | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/fitness-next-month.json`         | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/fitness.json`                    | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/free-ride-target.json`           | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/heart-rate-adjustment.json`      | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/heart-rate-analysis.json`        | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/heart-rate-library.json`         | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/heart-rate-line.json`            | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/heart-rate-ride.json`            | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/heart-rate-step.json`            | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/heart-rate-visual.json`          | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/heart-rate-warnings.json`        | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/lap-average-power.json`          | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/music-dock.json`                 | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/new-workout.json`                | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/no-help.json`                    | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/notation-help.json`              | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/onboarding-setup.json`           | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/onboarding.json`                 | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/pairing-failure.json`            | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/plan-picker.json`                | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/preride-music-genre.json`        | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/preride-music-link.json`         | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/preride-music-new-genres.json`   | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/preride-music-warning.json`      | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/preride-music.json`              | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/remote-heart-rate.json`          | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/remote-not-paired.json`          | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/remote-ride.json`                | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/ride-coach.json`                 | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/ride-delete-confirm.json`        | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/ride-live-chart.json`            | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/ride-live-grid.json`             | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/ride-music-blocked.json`         | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/ride-music-off.json`             | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/ride-music-play-pause.json`      | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/ride-music.json`                 | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/ride-saved-calendar-list.json`   | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/ride-saved.json`                 | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/ride-step-countdown.json`        | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/ride-timer-size.json`            | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/ride.json`                       | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/settings-autosave.json`          | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/settings-music-sources.json`     | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/settings-privacy.json`           | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/settings-remove-playlists.json`  | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/settings-signed-in.json`         | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/settings-signed-out.json`        | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/settings-spotify-playlists.json` | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/settings-stored.json`            | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/settings.json`                   | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/sidebar-nav.json`                | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/starter-workouts.json`           | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/storage-warning.json`            | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/timer-size.json`                 | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/welcome-sign-in.json`            | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/workout-editor.json`             | belongs to the app's own product and delivery                                                        |
| `scripts/shots/scenarios/workouts.json`                   | belongs to the app's own product and delivery                                                        |
| `scripts/shots/shard.mjs`                                 | belongs to the app's own product and delivery                                                        |
| `scripts/shots/shard.test.mjs`                            | belongs to the app's own product and delivery                                                        |
| `scripts/spotify-lookup.mjs`                              | belongs to the app's own product and delivery                                                        |
| `scripts/verify-pwa.mjs`                                  | belongs to the app's own product and delivery                                                        |

#### split (16)

| File                                | Reason                                                                           |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| `.github/workflows/incidents.yml`   | factory process mixed with app-specific wording; divide before moving            |
| `.gitleaks.toml`                    | factory process mixed with app-specific wording; divide before moving            |
| `.sandcastle/agentRuns.test.ts`     | factory process mixed with app-specific wording; divide before moving            |
| `.sandcastle/CODING_STANDARDS.md`   | factory process mixed with app-specific wording; divide before moving            |
| `.sandcastle/factory.env.example`   | factory process mixed with app-specific wording; divide before moving            |
| `.sandcastle/gates.test.ts`         | factory process mixed with app-specific wording; divide before moving            |
| `.sandcastle/portReporter.test.ts`  | factory process mixed with app-specific wording; divide before moving            |
| `.sandcastle/projectHooks.test.ts`  | factory process mixed with app-specific wording; divide before moving            |
| `.sandcastle/promptSlots.test.ts`   | factory process mixed with app-specific wording; divide before moving            |
| `factory.settings.json`             | factory process mixed with app-specific wording; divide before moving            |
| `scripts/checks/gateRules.test.mjs` | factory process mixed with app-specific wording; divide before moving            |
| `scripts/checks/guardrails.json`    | factory process mixed with app-specific wording; divide before moving            |
| `scripts/ci/pr-body.test.mjs`       | factory process mixed with app-specific wording; divide before moving            |
| `scripts/factory/factory.test.mjs`  | factory process mixed with app-specific wording; divide before moving            |
| `scripts/factory/manifest.json`     | its file list names the app's own files, so the list stays while the checks move |
| `scripts/factory/README.md`         | factory process mixed with app-specific wording; divide before moving            |
<!-- factory-manifest:end -->

## Extraction rehearsal

`pnpm factory:rehearse` is **the last step before the first publish**. It builds the standalone factory tree from the factory-class files in the manifest alone (with `FACTORY_SOURCE.json` naming the source commit), refuses if any factory file imports a file outside that boundary, then packs the tree into a tarball with `npm pack` and installs the tarball as a real dependency: into a fixture project, and into a copy of this app with the in-repo `factory/` folder removed. It checks that the `factory` command runs from `node_modules` in both, fails if any installed file reads a path (an import or an `import.meta.url` URL) outside the installed package, and runs the factory's own tests from the built tree laid over the app's own files in a git checkout of this repository (the factory files come from the tree, never from the checkout, so a file missing from the tree fails); these include the fixture project's ticket end to end with a fake tracker, agent and GitHub client, and the app's prompts, gates and settings. The tree is the whole content of the `software-factory` repository: besides the factory files and `FACTORY_SOURCE.json` it holds a generated `README.md`, `LICENSE`, `package.json` (its `test` script runs every factory test) and `tree-ci.yml` workflow, which runs with read-only permissions and no secrets, network, tracker or agent calls. It publishes nothing and changes no repository. It names each outside dependency; the manifest check lives inside the boundary. CI runs it on every pull request that changes a file the manifest classes as factory: the `Repo checks` job sets `FACTORY_REHEARSAL_BASE` and the check `factory-rehearsal` (`factory/scripts/checks/rehearsalCheck.mjs`) runs the rehearsal only then, so the required gate fails when it fails and a change with no factory file pays nothing. Code: `factory/scripts/factory/rehearse.mjs`, tested in `rehearse.test.mjs`.

## The project config

Everything project-specific comes from one file, the `project` section of `factory.settings.json`, validated by `factory/scripts/config/projectConfig.mjs`. A missing or invalid field stops the factory with one line naming it, for example `factory.settings.json project.gates must be a list of gate names.` The core reads nothing else about the project, and no file under `factory/` names this app (a test scans it).

| Field                                                    | Holds                                                                                           |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `packageManager`                                         | The tool the project uses (`pnpm`, `npm`, `uv`).                                                |
| `image`                                                  | The sandbox image name.                                                                         |
| `commands.install`, `commands.check`, `commands.ci`      | What `verify` runs on a clean export.                                                           |
| `commands.precommit`, `precommitFactory`, `precommitApp` | Pre-commit commands: always, when factory paths change, when app paths change.                  |
| `gates`                                                  | Names of the gates a ticket must pass, in order (a name the factory does not have is an error). |
| `labels.agent`, `labels.human`                           | The ticket labels for agent work and human checks.                                              |
| `filter`                                                 | GitHub search terms for the tickets this checkout picks up.                                     |
| `humanLimit`                                             | The most open human tickets per developer.                                                      |
| `standards`                                              | Paths of the standards documents the prompt slots name.                                         |

The `ci` section (commands, Node version, shards) and the prompt slots are read from the same file and `.sandcastle/project/`.

Example for a second stack (a Python project with `uv`; a runnable copy is `factory/scripts/config/fixtures/python-project/factory.settings.json`, tested in `projectConfig.test.mjs`):

```json
{
  "securityOwner": "your-login",
  "project": {
    "packageManager": "uv",
    "image": "sandcastle:my-python-project",
    "commands": {
      "install": "uv sync --frozen",
      "check": "uv run pytest",
      "ci": "uv run python -m ci --skip secrets",
      "precommit": ["uv run ruff check ."],
      "precommitFactory": ["uv run pytest tests/factory"],
      "precommitApp": ["uv run pytest tests/app"]
    },
    "gates": [],
    "labels": { "agent": "agent-ready", "human": "needs-human" },
    "filter": "assignee:@me",
    "humanLimit": 3,
    "standards": ["docs/STYLE.md"]
  }
}
```

## Upgrading the factory

This app pins one exact factory version in `factory.settings.json` (`factoryPackage.version`, for example `1.4.0`; never a range). Upgrading is one change: edit that one value (Dependabot opens the pull request), let the project's CI run, merge. Rolling back is the same change with the previous version.

`engine` in the same file is the range of factory versions this config supports. The factory refuses to start with one line (`engine ... does not support factory version ...`) on a version outside it, so raise `engine` in the same pull request when a new version needs a project change (its notes say so). Do not edit a copy of the factory in this repo: until the pinned version is first run on a real ticket, the in-repo `factory/` folder stays as the working copy and is removed in the same change that proves that run.

## Required checks

A project lists the checks its branch ruleset requires in one place, the
`requiredChecks` array in `factory.settings.json`. A check made by a reusable
workflow is named "caller job / called job" (for example `Checks / Repo checks`).
The `factory-required-checks` repo check fails when a workflow change renames or
removes a listed check, naming the old and the new check. `rulesetProblems` in
`factory/scripts/checks/requiredChecks.mjs` compares a ruleset's required
contexts with the list. A ruleset change is made by the owner, never by an
agent: change the list and the ruleset together.

## Calling the factory's shared workflows

`ci.yml`, `gardener.yml` and `pr-body.yml` call the factory's reusable workflows by a pinned version tag, for example `johndowen/software-factory/.github/workflows/factory-ci.yml@v0.0.0`, not by local path, so CI upgrades with the factory version. All three name the same tag; raise them together with `factoryPackage.version`. The smoke check and deploy stay local. The check names the ruleset requires are unchanged (`factory-required-checks` resolves a pinned call to the same names).

The private `software-factory` repository must allow this one to call its workflows: in that repository, Settings, Actions, General, Access, choose "Accessible from repositories owned by johndowen". When it is off, the pull request run fails at once with a "workflow was not found" error on the call; turn the setting on and rerun. This and the cross-repository call itself can only be confirmed by the first real run on a pull request.
