# Each developer runs their own factory, in the sandbox Sandcastle recommends for their OS

This extends ADR 0004, which still holds for Windows. The factory was built for one developer on Windows: Docker containers driven from WSL2, one factory at a time, one shared human queue. The project now has a developer on macOS as well, and both want to run a factory at the same time.

Each developer runs their own factory on their own machine, for the tickets assigned to them (`assignee:@me`, the default filter). Every ticket a factory files is assigned to the developer it runs for, and each developer has their own human queue of `ready-for-human` tickets, up to the human ticket limit (`humanLimit` in `scripts/gardener/plan.mjs`). Two factories never pick up the same ticket, and one developer's backlog of human checks never stops the other's factory.

The sandbox follows the Sandcastle docs, which recommend the OS's native sandbox for local work: Seatbelt on macOS. Docker stays the default on Linux and WSL2, so the existing Windows setup keeps working unchanged; Bubblewrap is available there by setting `FACTORY_SANDBOX=bwrap`. The choice is per checkout, in `.sandcastle/factory.env`.

## Considered options

- **Docker on every OS.** One image everywhere, but a Mac developer would install and run Docker Desktop for something the Sandcastle docs do without.
- **Native sandboxes on every OS.** Closest to the docs, but it would force a new setup on the Windows developer, whose Docker factory works today.

## Consequences

- A native sandbox runs the host's own tools, so the factory's toolchain on macOS is whatever is installed there, not the Dockerfile. Preflight checks the tools the agents need, including that corepack's pnpm (the pinned version) comes before Homebrew's, which cannot switch versions inside Seatbelt.
- Native sandboxes share the host's network, so each one is given its own browser-test port (`E2E_PORT`), and the Playwright browsers are mounted read-only from the host cache.
- Sandcastle's Seatbelt profile forbids registering Mach services, which Chromium on macOS does at startup to talk to its child processes, so browser tests crash there. The profile takes no extra rules, so a pnpm patch (`patches/@ai-hero__sandcastle@0.14.0.patch`) adds two: Chromium may register and look up `org.chromium.*` services. `--single-process` avoids the crash without a patch but allows only one browser context, and most of the suite failed with it. When Sandcastle is upgraded, the patch must be redone or dropped; `pnpm install` fails while it no longer applies.
- Claude Code keeps its temp files in `/tmp/claude-<uid>`, outside what Seatbelt lets it write, so each native sandbox gets its own writable temp dir as `CLAUDE_CODE_TMPDIR`.
- macOS limits a Unix socket path to 103 bytes. Sandcastle nests its private temp dir (a `sandcastle-seatbelt-` folder) under `TMPDIR`, and `tsx` opens `<tmp>/tsx-<uid>/<pid>.pipe` there. A long per-user `TMPDIR` breaks the planner, so a native sandbox on macOS moves `TMPDIR` to `/private/tmp` when the socket path would not fit, and preflight stops with a `preflight:` line if even that does not fit. `pnpm test:factory` covers the length arithmetic.
- Docker on a Mac is not a working fallback: the planner runs against the checkout itself, whose `node_modules` hold macOS binaries the Linux container cannot run. This is unchanged from before and does not affect Docker on WSL2.
- Seatbelt contains accidents and prompt injection but is weaker than Docker's VM boundary (the Sandcastle docs say so). It hides the developer's own logins, so agents use the tokens in `.sandcastle/.env`.
- A collaborator on a repo in someone else's personal account cannot use a fine-grained GitHub token, so collaborators use a classic token with the `repo` scope.
