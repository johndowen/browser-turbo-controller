# browser-turbo-controller

## Software factory

Features are built by the Sandcastle factory, not by hand. Tickets and specs live in GitHub Issues (`gh` CLI). Each developer runs their own factory on their own machine, for the tickets assigned to them. Agents run in the sandbox the Sandcastle docs recommend for the OS: Seatbelt on macOS, Docker (or opt-in Bubblewrap) on Linux and WSL2.

- **macOS:** run from the checkout itself, usually a feature worktree: `scripts/factory/launch.sh`. Launch from a normal terminal or `! scripts/factory/launch.sh`, never from an already-sandboxed shell (macOS cannot nest Seatbelt).
- **Windows: run from WSL2.** `pnpm run sandcastle` from `~/projects/browser-turbo-controller` (a clone on the Linux filesystem), never from `C:\dev` or `/mnt/c`.
- **Prerequisites:** depend on the sandbox (`FACTORY_SANDBOX` in `.sandcastle/factory.env`; default `seatbelt` on macOS, `docker` elsewhere); `scripts/factory/README.md` lists them. Docker needs the engine running (Docker Desktop, WSL integration on) and image `sandcastle:browser-turbo-controller`. Seatbelt needs the agents' tools on the host, including pnpm via corepack and Playwright's Chromium. Auth lives in `.sandcastle/.env`; never print or commit it. Each checkout has its own copy: on Windows the loop reads the WSL clone's, never the Windows checkout's. The loop checks these itself and stops with a `preflight:` line.
- **Commands:** `scripts/factory/README.md` (`status`, `launch`, `verify`, `ship`; from Windows, run them with `scripts/factory/wsl.sh`).
- **What the loop picks up:** every open `ready-for-agent` ticket that is not a "Spec:" ticket, has no open blockers, and matches the checkout's filter (GitHub search terms in `FACTORY_FILTER` or `.sandcastle/factory.env`; default `assignee:@me -label:security`, so a feature factory never picks up `security` tickets). Agent filters should include `no:assignee` so two filters never match one ticket. See `scripts/factory/README.md`. Tickets run in parallel and merge into the checkout's _current_ branch. When every ticket is done and the merger's checks passed, the loop itself runs `ship --open-only` (push the feature branch, open or update its pull request); it does not ship a failed loop, a branch behind `origin/main` or an empty branch, says why in the verdict, and `FACTORY_SHIP=off` keeps it from shipping. It never pushes `main` or `release` (check `factory-push`).
- **Before running it,** list the tickets it will pick up and confirm. Launch it detached with `scripts/factory/launch.sh` so a killed shell does not orphan sandboxes.
- **Do not hand-implement features.** A prototype is throwaway: discard it and put what it taught into a ticket.
- **Human queue:** at most 8 open `ready-for-human` tickets per developer (assigned to them; set by `humanLimit` in `scripts/gardener/plan.mjs`; a test keeps this number in step), each labelled `P1` to `P3`. `scripts/factory/status.sh` shows your count. At the limit, the merger adds a criterion to one of your existing human tickets instead of creating another. Every ticket a factory files is assigned to the developer it runs for.
- **Human-only checks** (real hardware, whether something looks right) are tickets labelled `ready-for-human`, written as prose. Never put them as checkboxes in an agent's acceptance criteria. Overflow and clipping at phone (390) and desktop (1280) are asserted by `e2e/layout-sweep.spec.ts` as part of building the screen (the band of about 800 to 900 px, where cards switch layout, is untested), and review rejects a screen missing from it. Never write a ticket or a criterion that asks for a width check.
- **Parallel features:** one branch per feature (`feature/<name>` off `main`), each tested from its own `git worktree` with its own dev-server port. Create it with `scripts/new-worktree.sh feature/<name>`: it lands in `../browser-turbo-controller-wt`, outside this session's folders, so add that folder to the session before editing there. Each developer runs one factory at a time, and only the tickets of the feature it is building may be `ready-for-agent` and assigned to that developer, except `security` tickets (below). Developers' factories run at the same time, separated by assignee. Each feature reaches `main` through a pull request, merged one at a time once CI is green. The door rule lives in `scripts/ci/door.mjs` and nowhere else; `ship` decides the door from the diff, not the body, merges a two-way door itself once CI is green, holds a one-way door with the reason, and waits for the release and deploy. A pull request that is a two-way door (its Merge Danger "Door" says two-way, the Door `scripts/ci/pr-body.mjs` validates in CI and `ship` writes: a revert undoes it) is merged by the agent with a merge commit as soon as CI is green, without asking. A one-way door (deleting or migrating data, changing Clerk, Vercel or GitHub settings or secrets, anything a revert does not undo) waits for the owner. Never merge on red CI, and stop if a production check fails after a deploy. The factory opens the pull request itself but never pushes `main` or `release`; merging stays with `ship`.
- **Security lane:** every `security` ticket belongs to the one security owner named in `factory.settings.json` (`securityOwner`; a missing or invalid value is an error, never a fallback). The owner runs them between features with `FACTORY_FILTER="assignee:@me label:security"` on a fresh `security/<name>` branch (`scripts/new-worktree.sh security/<name>`, same worktree path, so switch lanes rather than hold both), shipped by pull request and discarded once merged. Preflight refuses a filter that disagrees with the branch. Security human tickets count against the owner's 8.
- **Release:** after a pull request merges, CI re-runs on `main`, advances `release` when green, and deploys to Vercel production from `deploy.yml`.

## Owner rules

Every rule the owner has given an agent lives here or in a check, never only in session memory. `docs/owner-rules.md` lists each rule and where it lives; `scripts/checks/guardrails.json` links each to its check or its reason.

- **Owner plans specs; the factory agent does the housekeeping.** The owner plans feature specs. The factory agent runs hardening, gardening, logging and spec housekeeping on its own.
- **Two-way doors are shipped without asking; the owner gets one batch.** A factory agent may launch, ship and merge a two-way-door pull request without asking. It brings the owner only one-way doors, human checks and feature decisions, together in one batch.
- **Tickets are named by number and title.** Say `#531 Owner rules ...`, never the title alone, when talking to the owner.
- **No code comments** (check `comments`) and **no ADR folder** (check `no-adr-folder`; the rules ADRs once held are checks, tests or the entries in `scripts/checks/guardrails.json`, and nothing points at an ADR, check `adr-mentions`).
- **Only a lookup-only Spotify app's values may be passed to factory sandboxes.** `SPOTIFY_LOOKUP_CLIENT_ID` and `SPOTIFY_LOOKUP_CLIENT_SECRET` in `.sandcastle/factory.env` must belong to a dedicated app that can only read the public catalogue, never a Rider or account app.
- **Stage gates read every criteria heading and match equivalent wording.** The traceability gate traces criteria under `## Acceptance criteria` or `## Criteria`, with or without checkboxes, and the assumptions-ledger gate reads a ledger line inside any comment (incident #439; tests in `.sandcastle/gates.test.ts`).
- **The merger shows its output as it runs and never hides it behind a buffer.** Long merger commands run through `scripts/factory/stream-run.mjs` (tests in `scripts/factory/stream-run.test.mjs`).
- **A ticket that failed its gates is never merged unless a later attempt passes them.** An implementer run with no new commits on a branch that is ahead of the feature branch still runs the reviewer and the gates (incident #548; tests in `.sandcastle/loop.test.ts`).
- **Factory tickets are assigned to their own developer.** The factory labels a ticket `ready-for-agent` only when it is assigned to the developer it runs for (check `ready-assignee`).
- **The Ride File is an append-only log and riding never waits on the network.** Never mutate or rewrite stored Ride lines; starting, riding and finishing a Ride need no sign-in, network or server.
- **Outside activity sites are not integrated, except intervals.icu.** No sign-in, stored credentials, server functions or automatic upload for any other site, and a new outside service is the owner's decision. Connection tokens never reach a Ride File, export or backup.
- **The browser suite starts from a saved set-up app.** New browser tests start from the saved state in `e2e/global-setup.ts`; only tests of setup itself opt out.
- **Error reports carry nothing about the Rider.** Reports are built by allow-listing fields, so adding a field needs the owner's approval in the ticket.

## UX standard

Every screen follows `.sandcastle/UX_STANDARD.md` (guided, uncluttered screens). The plan, implement and review prompts point at it, and review rejects breaches.

## Issue tracker

GitHub Issues through `gh`. Do not write tickets as local markdown files. State the outcome a ticket must reach and leave the fix to the agent; a fix a linter suggests is a hypothesis to check against the code, not a criterion.

Assign every ticket you create to the person you are working for: pass `--assignee @me` to `gh issue create` (`@me` is whoever is logged in to `gh`). This applies to tickets and specs made through `/to-tickets` and `/to-spec`. Several developers can run a factory, so the owner of a ticket must be visible.

A correction to an agent becomes a mechanical check (in `pnpm check:repo`, the lint, a test or the secret scan) recorded in `scripts/checks/guardrails.json`, or, only when a machine cannot enforce it, a `prose` ledger entry with a reason. A ticket raised from a correction asks for that check or entry, never for a prompt edit, and is labelled `guardrail`.

## Windows shell notes

- Inline `wsl.exe -- bash -c '...'` mangles quoting from Git Bash. Use `scripts/factory/wsl.sh`, or write a script file and run `MSYS_NO_PATHCONV=1 wsl.exe -d Ubuntu -- bash /mnt/c/...`.
- Read WSL files via `wsl.exe`, or open them in an editor with `code \\wsl.localhost\Ubuntu\home\<user>\...` (the VS Code WSL extension is not installed). WSL has `python3`; Windows has none, so a bare `python` call hangs.
