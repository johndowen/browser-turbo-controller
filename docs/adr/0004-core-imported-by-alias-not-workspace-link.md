# The web package imports core by path alias, not a pnpm workspace link

`web` imports `@turbo/core` through a TypeScript `paths` entry and a Vite alias that point at `core`'s source, rather than depending on it as a `workspace:*` package.

A workspace dependency makes pnpm create a symlink in `packages/web/node_modules`. When an agent runs in a Docker container on a Windows host (Sandcastle), that symlink is created as a Linux-style link that Windows cannot read or delete, so Sandcastle's worktree cleanup fails with "Function not implemented" after every run.

Consequences: edits to `core` are seen by `web` without reinstalling; `core` still cannot import from `web` (enforced in `core`'s own TypeScript settings). If a second package ever needs `core`, add the same alias rather than a workspace link.
