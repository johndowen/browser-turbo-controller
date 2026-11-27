## Problem Statement

The owner builds several projects and wants the same software factory on all of them. Today the factory (the loop, the supervisor, the gates, the planner, implementer, reviewer and merger prompts, the command line, the door rule, the gardener, the generic checks, the Port reporter and the shared workflows) lives inside one project, the Rider app. Other projects can only copy it, and a copy never receives a later improvement. Part of the factory is mixed with that app's own code (its Spotify and Apple Music environment, its smoke checks, its storage and glossary rules), and the owner rules in the project's instructions mix factory rules with Rider-app rules. A change to the factory cannot be made once and applied to every project, and the factory cannot be tested against anything but the app it sits in.

Three tickets already start this work (the factory takes everything project-specific from one config, the app uses the factory as a pinned released version, CI and release run only what a change touches). Nothing ties them to a product the owner can release, version and roll out to other projects.

## Solution

The factory becomes its own product in its own repository, with its own releases. A project installs one exact version of it, keeps only its own project config (and its own rules, standards and checks), and runs it. The owner changes the factory in one place, releases it, and every project upgrades to the new version through an upgrade pull request that the project's own CI tests before it merges, with one project taking each release first.

The first project to run it is the Rider app, unchanged in behaviour, then a second of the owner's projects proves it works for a different stack. Everything about the factory that a project can set lives in the project config; nothing in the factory names the Rider app.

## User Stories

1. As the owner, I want the factory in its own repository, so that it is one product and not a copy inside each project.
2. As the owner, I want to change the factory once and release it, so that every project can receive the change.
3. As the owner, I want each project to pin one exact factory version, so that a project never changes behaviour unless I choose to upgrade it.
4. As the owner, I want an upgrade pull request opened in each project when a new factory version is released, so that upgrading is a normal reviewed change.
5. As the owner, I want a project's own tests to run on the upgrade pull request, so that a bad release is caught in that project before it merges.
6. As the owner, I want one project to take each release first (a canary), so that a problem shows up in one project and not all of them.
7. As the owner, I want a release to say whether it is safe to take or needs a project change, so that I know what an upgrade will cost.
8. As the owner, I want the factory to refuse to start on a version the project's config does not support, so that a mismatch fails clearly and early.
9. As the owner, I want a project to extend the factory's prompts, guardrails and checks by layering its own on the factory's baseline, so that no project ever forks a file and loses upgrades.
10. As the owner, I want all project-specific settings in one project config (package manager, test and build commands, sandbox image, gates, labels, filters, standards, human queue limit), so that I know where to look.
11. As the owner, I want a config that is missing or invalid to stop the factory with one line naming the field, so that I can fix it without reading the code.
12. As the owner, I want nothing in the factory to name the Rider app, its Rider or its screens, so that it is correct for any project.
13. As the owner, I want my owner rules split into rules for every project (they ship with the factory) and rules for one project (they stay with it), so that a rule is written once where it belongs.
14. As the owner, I want every shared rule to still be a mechanical check or a recorded reason, so that moving it loses nothing.
15. As the owner, I want the generic checks (comments, secrets, gate rules, outcome rules, push rules) to ship with the factory, and the Rider app's own checks (storage, glossary, boundaries) to stay with the app, so that each project carries only its own.
16. As the owner, I want the gardener, the door rule and the shared workflows to be part of the factory, so that every project merges two-way doors and holds one-way doors the same way.
17. As the owner, I want a project to call the factory's shared workflows by a pinned reference, so that CI behaves the same everywhere and upgrades with the version.
18. As the owner, I want the factory's own tests to run against a small fixture project with a different stack, so that the factory is proven to work beyond the Rider app.
19. As the owner, I want the factory to build and ship its own changes with itself, so that I use what I release.
20. As the owner, I want the Rider app to behave exactly as it does today after it moves to the released factory, so that extraction is not a rewrite.
21. As the owner, I want the in-repo copy of the factory removed from the Rider app once it runs on the released version, so that there is one source of truth.
22. As the owner, I want a second of my projects to adopt the factory by writing a config and nothing else, so that onboarding a project is small.
23. As the owner, I want a command that sets up a new project with a starter config and the shared workflows, so that I do not copy files by hand.
24. As the owner, I want one place to see which factory version every project runs and which projects are behind, so that I can roll out upgrades with confidence.
25. As the owner, I want the factory's tickets to live in the factory's repository and be worked by the factory, so that factory work is tracked like any other project.
26. As the owner, I want a project's own tickets to stay in that project, so that its factory only works its own tracker.
27. As the owner, I want secrets and tokens to stay in the project that uses them and never in the factory repository, so that the security boundary does not move.
28. As the owner, I want a project to run the factory on the same machine and sandbox rules as today (WSL2 and Docker, or Seatbelt), so that extraction does not change how I run it.
29. As a developer on a project, I want the factory's commands to behave the same in every project, so that I learn them once.
30. As the owner, I want a rollback to the previous version to be one change, so that a bad release is cheap to undo.

## Implementation Decisions

- **The factory is a versioned product.** It has its own repository, its own continuous integration, a release process with semantic versions, and release notes that say whether a release needs a project change. It is consumed by an exact pinned version.
- **One seam: the project config.** Everything a project may set goes through one validated config; the factory core reads nothing else about the project. This builds on the existing ticket that makes the factory take everything project-specific from one config, and the ticket that makes the Rider app use a pinned released version. This spec is the product around them and replaces neither.
- **Layering, not forking.** Prompts, guardrails and checks have a factory baseline and a project layer. A project adds to a layer and never edits the baseline. A project may switch off a baseline item only with a stated reason recorded in its config.
- **What moves and what stays.** The loop, supervisor, gates, command line, prompts, door rule, gardener, generic checks, shared workflows, Port reporter and sandbox base image move to the factory. The app's code and domain checks, its owner rules specific to it, its standards, glossary and sandbox additions stay in the project. A file-by-file classification is the first deliverable and is recorded before anything moves.
- **Owner rules are split.** The project instructions are rewritten so factory-wide rules come from the factory and project rules stay local; every rule keeps its mechanical check or its recorded reason, and each check moves with the rule it enforces.
- **Shared workflows are reusable.** Projects call the factory's workflows by a pinned reference, so they upgrade with the version. The door rule lives in one place only.
- **Distribution: a public scoped npm package.** It pins one exact version, upgrades with a normal pull request, installs with no token, and tests cleanly. The owner creates the npm account or organisation and a publish token once; that is a task for the owner, held as a human ticket. GitHub's own package registry and a git tag dependency were considered and not chosen (the first, as understood and not tested, needs a token even for a public package).
- **Releases.** A release is a pull request the factory prepares (a version bump and release notes built from the merged tickets, saying whether it is safe to take or needs a project change). Only the owner merges it, and CI then publishes the package and tag. Publishing cannot be fully undone, so it is a one-way door. Versions are semantic; a breaking change is a major version.
- **Upgrade path.** Dependabot opens an upgrade pull request in every project that pins the factory. A patch or minor upgrade merges itself once that project's CI is green, because a revert undoes it; a major upgrade waits for the owner. A refusal to start on an unsupported version is part of the factory.
- **Rollout order.** The factory's fixture project proves each release before it is published, then the Rider app takes it first of the real projects, then the others once it is clean.
- **Config.** One validated JSON file, the existing factory settings file extended (engine version range, commands, gates, labels, filters, sandbox layer, limits). It holds no code; a project's own checks and prompt additions are referenced from it by path. A missing or invalid field stops the factory with one line naming it.
- **Prompt layering.** Each engine prompt (plan, implement, review, merge, browser fix) has named slots (for example standards, domain terms, extra rules) that a project fills from its own files. A project cannot edit the baseline text, and an unknown slot is an error.
- **Baseline rules a project can never switch off:** never push the main or release branch, the secret scan, a one-way door is held for the owner, the human queue limit, and never weakening or deleting a test. Any other baseline item may be switched off only with a reason recorded in the config.
- **Sandbox images.** The factory publishes a small base image (git, the GitHub command line, the secret scanner, the agent user) and stack layers on top (Node with pnpm, the browser test runtime, later Python) as public images. A project picks a layer in its config and may add its own layer on top.
- **Concurrency.** One factory runs at a time per developer across all projects, as today, until the usage-allowance work decides how to split the allowance.
- **Starter template.** The SPA starter template becomes a thin starter that depends on the factory (a config and the shared workflows, no copied factory files). The factory stays stack-neutral so other starters (a backend app, a Python project) can be added later.
- **Expand then contract.** The Rider app keeps its in-repo copy of the factory working until it has run a real ticket from the released version and shipped it. Only then is the copy removed. No step leaves the owner without a working factory.
- **Fixture project.** A small Node project with npm and a different gate set lives in the factory repository's tests and runs a ticket end to end with a fake tracker and a fake agent. A fixture for another stack such as Python is added only when a project of that kind adopts the factory.
- **Three proofs.** The second project, `mobile-bike-mechanic` (not yet code), tests the new-project path from the starter. The Rider app proves that an existing codebase can move over. The fixture proves a different stack.
- **Home and history.** The factory lives in the existing, empty `software-factory` repository, public, under the MIT licence. It starts as a fresh copy of the factory files with a note of the Rider app commit they came from; the Rider app's history stays in the Rider app.
- **Self-hosting.** The factory builds its own changes with itself, pinned one release behind, with a manual way to pin an older release.
- **Where tickets live.** The factory's own tickets, including the existing Port and agent tickets and these two specs, move to the factory repository in one batch with an issue transfer, and only once the factory can run its own tickets; until then the Rider app's factory keeps working them. Labels and blocked-by links are redone after the move. A project's tickets stay in the project. The factory picks up tickets only from the repository it runs in.
- **Security boundary.** Port keys, Clerk, Vercel and other secrets stay in the projects that use them. The factory repository holds none, and the owner rule about only passing a lookup-only Spotify app's values to sandboxes stays with the Rider app.
- **Decisions by the owner, settled by an interview on this spec.** Everything above that names a choice (home, visibility and licence, fresh start, distribution, releases, upgrades and merge policy, rollout order, config, prompt layering, baseline rules, sandbox images, fixture, the three proofs, self-hosting, ticket transfer, concurrency and the starter template) was decided by the owner and is not open.

## Testing Decisions

- **The seam is the factory's public contract:** the config and the commands (status, launch, group, branch, ship, verify, stop) and the outcome it writes. A good test installs a factory version into a fixture project, runs a ticket against a fake tracker and a fake agent, and checks external facts: the commands behave, the outcome record is right, the pull request is opened, the gates ran. No test reaches into private functions.
- **Tests that must exist:** the same core runs two fixture projects with different stacks from config alone; no part of the core names the Rider app; the Rider app's config reproduces today's behaviour; an invalid or missing config stops with one line naming the field; an unsupported version is refused; a layered prompt, guardrail and check apply and the baseline cannot be edited by a project; a release produces an upgrade pull request that fails when the project's tests fail; a rollback restores the previous behaviour.
- **Proof on the Rider app:** a real factory run on the Rider app builds and ships one ticket on the released version, and the run is recorded before the in-repo copy is removed.
- **Prior art:** the existing factory tests (loop, supervisor, gates, outcome, status, ship, install and stream scripts), the existing repo checks and guardrails ledger, and the tickets for the config and the pinned version.

## Out of Scope

- Port reports, scorecards and the orchestration agents (triage, product owner, FinOps) for each project; they are a separate spec that depends on this one.
- Changing how the factory decides what to build, its gates, or its prompts beyond moving them and layering them.
- A hosted or multi-user service; the factory still runs on each developer's own machine.
- Migrating projects other than the Rider app and one adopting project.
- Publishing the factory outside the owner's projects.

## Further Notes

- Existing tickets this spec builds on: the config ticket, the pinned-version ticket, and the one that makes CI run only what a change touches. The ticket breakdown from this spec should reuse them and add what is missing: the repository, releases, upgrade pull requests, the canary, the layering, the owner-rule split and the second project.
- The Port-as-code and agent tickets already filed (a factory page in Port, scoring in Port, a run's last state, the triage, product owner and FinOps agents) belong to the factory repository once it exists and are covered by the companion spec.
- Domain terms: Factory, Owner, Ticket, Gate, Door (one-way and two-way), Branch, Gardener, Guardrail.
- The ticket-by-ticket breakdown comes next, with `/to-tickets`.

## Owner decision update (2026-11-27): the factory is private, on GitHub Packages

The owner decided not to make the factory's intellectual property public, and then chose GitHub Packages over npm. This replaces the earlier decisions for visibility, licence and distribution:

- The `software-factory` repository is **private**, not public MIT. The licence is proprietary.
- The package is a **private scoped package on GitHub Packages** (`@<github-username>/software-factory`), not a public npm package. Its visibility follows the private repository. There is no npm account.
- The factory repository's CI publishes with its built-in token. Project repositories read it with the built-in token once the package grants them access; Dependabot, the owner's machines and the sandboxes use one read-only token (`read:packages`), held as a Dependabot secret in each project (a personal account has no organization secrets).
- Dependabot needs a private registry entry for `https://npm.pkg.github.com` in its configuration.
- Calling the factory's shared workflows by pinned reference from a private repository needs that repository's Actions access setting to allow repositories under the same owner.
- Whether the sandbox base images stay public is an open question for the owner. A private image needs a token to pull.

Everything else in this spec is unchanged. The tickets affected are updated: the access set-up, the standalone factory tree's licence and wording, the push to the factory repository, releases, upgrade pull requests and the pinned workflow references.
