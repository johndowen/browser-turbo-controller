# Factory commands

Four commands for the Sandcastle factory. They run inside WSL2 against the clone at `~/projects/browser-turbo-controller` (set `FACTORY_CLONE` to use another). From Windows, run them through the wrapper: `scripts/factory/wsl.sh <command>`.

| Command            | What it does                                                                                                               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `status`           | The clone's branch, whether the loop is running, its latest log, and the tickets it would pick up next.                    |
| `launch`           | Starts the loop detached. It stops with a `preflight:` line if the token, branch, working tree, Docker or image is wrong.  |
| `verify [ref]`     | Runs `pnpm check`, `pnpm build` and `pnpm test:e2e` in a sandbox container, on a clean export of the ref (default `HEAD`). |
| `ship [--dry-run]` | Pushes the clone's branch to `main` as a fast-forward only, without switching branches.                                    |

`.sandcastle/.env` is per clone: the loop reads the WSL clone's copy, not the Windows checkout's.
