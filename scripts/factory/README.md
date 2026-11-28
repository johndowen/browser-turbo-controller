# Factory commands

The factory is its own product. This repository installs one exact released version of the `@johndowen/software-factory` package and keeps only its project config (`factory.settings.json`), its project layer (`.sandcastle/project/`, `.sandcastle/CODING_STANDARDS.md`, `.sandcastle/UX_STANDARD.md`, `scripts/checks/`) and the pinned dependency. The package's own README describes the loop, the gates and the verbs.

Run it with `pnpm factory <verb>`: `launch`, `status`, `group`, `verify`, `ship`, `branch`, `stop`, `sync`, `doctor`, `logs`, `next`, with `--json` for programs. `pnpm check:repo`, `pnpm dead-code`, `pnpm gardener`, `pnpm ci:all` and the pre-commit hook run from the installed package too.

## Installing the package

The package is private on GitHub Packages. Installing needs a token that can read it: put `//npm.pkg.github.com/:_authToken=<token>` in your user `~/.npmrc` (never in this repository) or export `FACTORY_READ_TOKEN`. CI uses the repository secret `FACTORY_PACKAGES_TOKEN`. The scope registry is named in `.npmrc`; no token is.

## One version everywhere

`package.json` (`@johndowen/software-factory`), `factory.settings.json` (`factoryPackage.version`) and the `@v<version>` tag on the reusable workflow calls in `.github/workflows` (`ci.yml`, `gardener.yml`, `pr-body.yml`, and the smoke check inside `ci.yml`) name one exact released version, never a range. A test (`scripts/ci/appWorkflows.test.mjs`) fails when they differ, and fails when any command, hook, check or workflow of this app runs something from a `factory/` folder of this repository.

## Upgrading the factory

Upgrading is one change: raise the version in those three places (Dependabot opens the pull request), let the project's CI run, merge. A patch or minor upgrade merges on green; a major waits for the owner. Rolling back is the same change with the previous version. `engine` in `factory.settings.json` is the range of factory versions this config supports; the factory refuses to start outside it, so raise it in the same pull request when a release's notes say a project change is needed. Never edit the installed package.

## Required checks

The checks the branch ruleset requires are listed in `requiredChecks` in `factory.settings.json`. A check made by a reusable workflow is named "caller job / called job" (for example `Checks / Repo checks`). A ruleset change is made by the owner, never by an agent: change the list and the ruleset together.

## Calling the factory's shared workflows

The private `software-factory` repository must allow this one to call its workflows: in that repository, Settings, Actions, General, Access, choose "Accessible from repositories owned by johndowen". When it is off, the pull request run fails at once with a "workflow was not found" error on the call; turn the setting on and rerun.

## Spotify song lookup

Set `SPOTIFY_LOOKUP_CLIENT_ID` and `SPOTIFY_LOOKUP_CLIENT_SECRET` in `.sandcastle/factory.env` (git-ignored) to the values of a dedicated Spotify app that can only read the public catalogue. Both reach every sandbox, and an agent runs `node scripts/spotify-lookup.mjs <track id>` to get the track's id and length. With either value missing, no sandbox sees a Spotify variable. Never use a Rider-facing or account app's values.

## What lives in Port

Port's set-up for the factory lives in `port/`: `ticketResolution.json` (the blueprint), `scorecard.json` (repository health) and `checks.json` (limits for the scheduled check). Change a file there and merge to `main`; the `Port apply` workflow runs the package's Port apply script, which changes only what differs and deletes no entity. Both Port workflows read `PORT_CLIENT_ID` and `PORT_CLIENT_SECRET` from repo secrets. Never put the values in the repo or in output.
