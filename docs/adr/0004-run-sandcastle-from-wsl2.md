# Sandcastle loops run from WSL2, with the repo on the Linux filesystem

Sandcastle's Docker provider bind-mounts a host worktree into a Linux container. With the repo on a Windows (NTFS) folder, files the container creates, mainly symlinks from pnpm installs, cannot be read or deleted from Windows, and Sandcastle's worktree cleanup fails with "Function not implemented". Sandcastle's docs name WSL2 with the repo on ext4 (not `/mnt/c`) as the Windows route.

We first worked around this on Windows (a path alias in place of the workspace dependency, line-ending normalisation, a hoisted linker) and then moved to WSL2. The path alias was removed again: `packages/web` depends on `@turbo/core` as a normal workspace package.

Consequences: run `pnpm run sandcastle` from `~/projects/browser-turbo-controller` inside WSL, never from `C:\dev`. `.gitattributes` and the hoisted `.npmrc` stay as harmless safeguards.

Extended by ADR 0015: each developer runs their own factory, and macOS uses the Seatbelt sandbox from the checkout itself. On Windows this ADR still applies.
