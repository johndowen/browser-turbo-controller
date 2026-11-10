# browser-turbo-controller

## Software factory

Features are built by the Sandcastle factory, not by hand. Tickets and specs live in GitHub Issues (`gh` CLI). Agents run in Docker containers, driven from WSL2.

- **Run from WSL2 only.** `pnpm run sandcastle` from `~/projects/browser-turbo-controller` (a clone on the Linux filesystem), never from `C:\dev` or `/mnt/c`. See `docs/adr/0004-run-sandcastle-from-wsl2.md`.
- **Prerequisites:** the Docker engine running (Docker Desktop, WSL integration on), image `sandcastle:browser-turbo-controller` (built from `.sandcastle/Dockerfile`), Node 22 via nvm, pnpm via corepack. Auth lives in `.sandcastle/.env`; never print or commit it.
- **What the loop picks up:** every open `ready-for-agent` ticket that is not a "Spec:" ticket and has no open blockers. Tickets run in parallel and merge into the clone's _current_ branch. The loop never pushes.
- **Before running it,** list the tickets it will pick up and confirm. Launch it detached (`setsid nohup`) so a killed shell does not orphan containers.
- **Do not hand-implement features** in the WSL clone. A prototype is throwaway: discard it and put what it taught into a ticket.
- **Human-only checks** (screens at three widths, real hardware) are tickets labelled `ready-for-human`, written as prose. Never put them as checkboxes in an agent's acceptance criteria.
- **Parallel features:** one branch per feature (`feature/<name>` off `main`), each tested from its own `git worktree` with its own dev-server port. Run one factory at a time, and only the running feature's tickets may be `ready-for-agent`. Merge each feature into `main` directly, one at a time. Pull requests are only for Dependabot (ADR 0007).
- **Release:** production is a release branch promoted by green CI (`docs/adr/0007-production-is-a-release-branch-promoted-by-green-ci.md`).

## UX standard

Every screen follows `.sandcastle/UX_STANDARD.md` (guided, uncluttered screens). The plan, implement and review prompts point at it, and review rejects breaches.

## Issue tracker

GitHub Issues through `gh`. Do not write tickets as local markdown files.

## Windows shell notes

- Inline `wsl.exe -- bash -c '...'` mangles quoting from Git Bash. Write a script file and run `MSYS_NO_PATHCONV=1 wsl.exe -d Ubuntu -- bash /mnt/c/...`.
- WSL files are not readable from Windows directly; read them via `wsl.exe`. WSL has `python3`; Windows has no Python.
