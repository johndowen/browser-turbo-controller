# Factory commands

Four commands for the Sandcastle factory. They run inside WSL2 against the clone at `~/projects/browser-turbo-controller` (set `FACTORY_CLONE` to use another). From Windows, run them through the wrapper: `scripts/factory/wsl.sh <command>`.

| Command            | What it does                                                                                                               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `status`           | The clone's branch, whether the loop is running, its latest log, and the tickets it would pick up next.                    |
| `launch`           | Starts the loop detached. It stops with a `preflight:` line if the token, branch, working tree, Docker or image is wrong.  |
| `verify [ref]`     | Runs `pnpm check`, `pnpm build` and `pnpm test:e2e` in a sandbox container, on a clean export of the ref (default `HEAD`). |
| `ship [--dry-run]` | Pushes the clone's feature branch to origin and opens (or updates) its pull request into `main`. Never pushes to `main`.   |

`.sandcastle/.env` is per clone: the loop reads the WSL clone's copy, not the Windows checkout's.

## Which tickets a factory picks up

Only open `ready-for-agent` tickets that match the clone's **filter**. Spec tickets and tickets with an open blocker are skipped whatever the filter. `status` lists the same tickets `launch` will run, then counts the ready tickets outside the filter and says why (for example `assigned to bob`, `no assignee`).

The filter is GitHub issue search terms: `assignee:<login>` (or `assignee:@me`), `label:<name>`, `no:assignee`, `no:label`, `has:assignee`, `has:label`, and a leading `-` to negate `assignee:` or `label:`. Terms are ANDed. Set it with `FACTORY_FILTER=...` in the environment, or in `.sandcastle/factory.env` (git-ignored, not secret; see `factory.env.example`). Default: `assignee:@me`, the tickets assigned to the logged-in `gh` user. An invalid filter stops the loop with a `preflight:` line.

Agent filters should include `no:assignee`, so a ticket assigned to a person always belongs to that person's factory and two filters never match the same ticket. Example bug agent: `FACTORY_FILTER=label:bug label:P1 no:assignee`.

## Gardener

A scheduled run (`.github/workflows/gardener.yml`, Mondays, or run it by hand) runs the repo checks (`pnpm check:repo`) and the dead-code report (knip, over `packages/core` and `packages/web`), and files one `ready-for-agent` ticket per violation, labelled `gardener` (dead-code findings also `dead-code`). A violation that already has an open ticket gets no second one. A run with no violations opens nothing and says so. Should a violation ever need a human, the run labels it `ready-for-human` only while fewer than 5 are open, and otherwise holds it back and says so.

`pnpm gardener` lists the violations without filing anything; `node scripts/gardener/run.mjs --file-tickets` files them. `pnpm dead-code` lists only the dead-code findings.

To declare an export intentionally public or an entry point once, add it to `knip.json`: a file under `entry`, or `"ignoreIssues": {"<file>": ["exports"]}`. It is then never reported.
