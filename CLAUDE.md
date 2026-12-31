# browser-turbo-controller

## Software factory

Features are built by the Sandcastle factory, not by hand. The factory is its own product: this repository installs one exact released version of `@johndowen/software-factory` (the version in `package.json`, `factory.settings.json` and the `@v` tag on the workflow calls in `.github/workflows` is always the same) and keeps only its project config, its project layer and its own checks. Tickets and specs live in GitHub Issues (`gh` CLI). Each developer runs their own factory on their own machine, for the tickets assigned to them.

- **Commands:** `pnpm factory <verb>` (`launch`, `status`, `group`, `verify`, `ship`, `branch`, `stop`, `sync`, `doctor`, with `--json` for programs). `scripts/factory/README.md` covers this project's side; the package's own README and `node_modules/@johndowen/software-factory/factory/OWNER_RULES.md` cover the factory.
- **Install:** the package comes from GitHub Packages and needs a token that can read it (`FACTORY_READ_TOKEN` locally, `FACTORY_PACKAGES_TOKEN` in CI). Never print or commit a token. Auth for agents lives in `.sandcastle/.env`.
- **Windows: run from WSL2.** `pnpm factory launch` from `~/projects/browser-turbo-controller` (a clone on the Linux filesystem), never from `C:\dev` or `/mnt/c`.
- **Sandbox:** Seatbelt on macOS (launch from a normal terminal, never from an already-sandboxed shell), Docker on Linux and WSL2 (run from a clone on the Linux filesystem, never from `C:\dev` or `/mnt/c`).
- **Before running it,** list the tickets it will pick up and confirm. Launch it detached with `pnpm factory launch`.
- **Do not hand-implement features.** A prototype is throwaway: discard it and put what it taught into a ticket.
- **Human queue and doors:** the human queue limit, the door rule and the security lane are the factory's (`factoryPackage` and `securityOwner` in `factory.settings.json`). A pull request is merged by the agent once CI is green, one-way and two-way doors alike (`door.holdOneWay` is off); the `oneWay` rules still name what is one-way. Never merge on red CI.
- **Upgrading the factory:** a Dependabot pull request changes the version everywhere at once; a patch or minor upgrade merges on green, a major waits for the owner.

## Owner rules

Every rule the owner has given an agent lives here or in a check, never only in session memory. The rules for every project ship with the factory and are written once in `node_modules/@johndowen/software-factory/factory/OWNER_RULES.md`. The rules below are this project's own; `docs/owner-rules.md` lists each rule and where it lives, and `scripts/checks/guardrails.json` links each to its check or its reason.

- **Only a lookup-only Spotify app's values may be passed to factory sandboxes.** `SPOTIFY_LOOKUP_CLIENT_ID` and `SPOTIFY_LOOKUP_CLIENT_SECRET` in `.sandcastle/factory.env` must belong to a dedicated app that can only read the public catalogue, never a Rider or account app.
- **The Ride File is an append-only log and riding never waits on the network.** Never mutate or rewrite stored Ride lines; A Rider needs an account and signs in to use the app; once signed in, starting, riding and finishing a Ride need no network or server, and a Ride still records while disconnected.
- **After a Ride is uploaded, the app never reads its Ride File; everything comes from the database.** A screen never takes a Ride File store; check `data-layer`.
- **Outside activity sites are not integrated, except intervals.icu.** No sign-in, stored credentials, server functions or automatic upload for any other site, and a new outside service is the owner's decision. Connection tokens never reach a Ride File, export or backup.
- **The browser suite starts from a saved set-up app.** New browser tests start from the saved state in `e2e/global-setup.ts`; only tests of setup itself opt out.
- **Error reports carry nothing about the Rider.** Reports are built by allow-listing fields, so adding a field needs the owner's approval in the ticket.
- **Never deploy a dev tool with the app.** The deploy job holds only the built files and wrangler, never the factory or its token; every package's `dependencies` hold no dev tool. Checks `deploy-install` and `dev-tools-in-dependencies`.
- **Nothing about a Ride is sent to an AI.** No Ride number, name, id, text or credential goes to a model; the Ride's page writes its debrief itself. Tested in `workerRoutes1137.test.ts`.
- **A Rider's AI tool reaches btc only through the MCP endpoint, and changes only what it added.** The Rider signs in with Clerk OAuth; the endpoint answers only for a verified token and changes nothing except Workouts and planned days it adds, edits or removes while the Rider allows it, and it edits or removes only those it added that the Rider hasn't changed since. It never returns a connection token, device id, key, route, position or home area, and error reports carry no query or answer. Its answers go only to the Rider's own signed-in AI tool. Tested in `mcp1910.test.ts`.
- **Every screen follows Vercel's Web Interface Guidelines; the earlier design rules are retired.**

## UX standard

Every screen follows Vercel's Web Interface Guidelines in `.sandcastle/UX_STANDARD.md`. The plan, implement and review prompts point at it, and review rejects breaches.

## Issue tracker

GitHub Issues through `gh`. Do not write tickets as local markdown files. State the outcome a ticket must reach and leave the fix to the agent; a fix a linter suggests is a hypothesis to check against the code, not a criterion.

Assign every ticket you create to the person you are working for: pass `--assignee @me` to `gh issue create` (`@me` is whoever is logged in to `gh`). This applies to tickets and specs made through `/to-tickets` and `/to-spec`. Several developers can run a factory, so the owner of a ticket must be visible.

A correction to an agent becomes a mechanical check (in `pnpm check:repo`, the lint, a test or the secret scan) recorded in `scripts/checks/guardrails.json`, or, only when a machine cannot enforce it, a `prose` ledger entry with a reason. A ticket raised from a correction asks for that check or entry, never for a prompt edit, and is labelled `guardrail`.

## Windows shell notes

- Inline `wsl.exe -- bash -c '...'` mangles quoting from Git Bash. Run the factory from inside WSL, or write a script file and run `MSYS_NO_PATHCONV=1 wsl.exe -d Ubuntu -- bash /mnt/c/...`.
- Read WSL files via `wsl.exe`, or open them in an editor with `code \\wsl.localhost\Ubuntu\home\<user>\...` (the VS Code WSL extension is not installed). WSL has `python3`; Windows has none, so a bare `python` call hangs.
