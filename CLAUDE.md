# browser-turbo-controller

## Software factory

Features are built by the Sandcastle factory, not by hand. Tickets and specs live in GitHub Issues (`gh` CLI). Agents run in Docker containers, driven from WSL2.

- **Run from WSL2 only.** `pnpm run sandcastle` from `~/projects/browser-turbo-controller` (a clone on the Linux filesystem), never from `C:\dev` or `/mnt/c`. See `docs/adr/0004-run-sandcastle-from-wsl2.md`.
- **Prerequisites:** the Docker engine running (Docker Desktop, WSL integration on), image `sandcastle:browser-turbo-controller` (built from `.sandcastle/Dockerfile`), Node 22 via nvm, pnpm via corepack. Auth lives in `.sandcastle/.env`; never print or commit it. Each clone has its own copy: the loop reads the WSL clone's, never the Windows checkout's. The loop checks these itself and stops with a `preflight:` line.
- **Commands:** `scripts/factory/README.md` (`status`, `launch`, `verify`, `ship`, run from Windows with `scripts/factory/wsl.sh`).
- **What the loop picks up:** every open `ready-for-agent` ticket that is not a "Spec:" ticket, has no open blockers, and matches the clone's filter (GitHub search terms in `FACTORY_FILTER` or `.sandcastle/factory.env`; default `assignee:@me`). Agent filters should include `no:assignee` so two filters never match one ticket. See `scripts/factory/README.md`. Tickets run in parallel and merge into the clone's _current_ branch. The loop never pushes.
- **Before running it,** list the tickets it will pick up and confirm. Launch it detached (`setsid nohup`) so a killed shell does not orphan containers.
- **Do not hand-implement features** in the WSL clone. A prototype is throwaway: discard it and put what it taught into a ticket.
- **Human queue:** at most 8 open `ready-for-human` tickets (set by `humanLimit` in `scripts/gardener/plan.mjs`; a test keeps this number in step), each labelled `P1` to `P3`. `scripts/factory/status.sh` shows the count. At the limit, the merger adds a criterion to an existing human ticket instead of creating another.
- **Human-only checks** (real hardware, whether something looks right) are tickets labelled `ready-for-human`, written as prose. Never put them as checkboxes in an agent's acceptance criteria. Overflow and clipping at phone (390) and desktop (1280) are asserted by `e2e/layout-sweep.spec.ts` as part of building the screen (the band of about 800 to 900 px, where cards switch layout, is untested), and review rejects a screen missing from it. Never write a ticket or a criterion that asks for a width check.
- **Parallel features:** one branch per feature (`feature/<name>` off `main`), each tested from its own `git worktree` with its own dev-server port. Create it with `scripts/new-worktree.sh feature/<name>`: it lands in `../browser-turbo-controller-wt`, outside this session's folders, so add that folder to the session before editing there. Run one factory at a time, and only the running feature's tickets may be `ready-for-agent`. Each feature reaches `main` through a pull request, merged one at a time once CI is green and the owner has reviewed it (ADR 0011). The factory never pushes or opens the pull request itself.
- **Release:** after a pull request merges, CI re-runs on `main`, advances `release` when green, and deploys to Vercel production from `deploy.yml` (`docs/adr/0007-production-is-a-release-branch-promoted-by-green-ci.md`, `docs/adr/0011-changes-reach-main-through-pull-requests.md`).

## UX standard

Every screen follows `.sandcastle/UX_STANDARD.md` (guided, uncluttered screens). The plan, implement and review prompts point at it, and review rejects breaches.

## Issue tracker

GitHub Issues through `gh`. Do not write tickets as local markdown files. State the outcome a ticket must reach and leave the fix to the agent; a fix a linter suggests is a hypothesis to check against the code, not a criterion.

Assign every ticket you create to the person you are working for: pass `--assignee @me` to `gh issue create` (`@me` is whoever is logged in to `gh`). This applies to tickets and specs made through `/to-tickets` and `/to-spec`. Several developers can run a factory, so the owner of a ticket must be visible.

## Windows shell notes

- Inline `wsl.exe -- bash -c '...'` mangles quoting from Git Bash. Use `scripts/factory/wsl.sh`, or write a script file and run `MSYS_NO_PATHCONV=1 wsl.exe -d Ubuntu -- bash /mnt/c/...`.
- Read WSL files via `wsl.exe`, or open them in an editor with `code \\wsl.localhost\Ubuntu\home\<user>\...` (the VS Code WSL extension is not installed). WSL has `python3`; Windows has none, so a bare `python` call hangs.
