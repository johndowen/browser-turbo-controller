# Factory tree review (#840, parent #804)

One-off review of the standalone factory tree before anything is pushed. The tree is private: proprietary notice, `UNLICENSED`, `publishConfig.access: restricted`.

## Changed in the tree builder

- `LICENSE`: MIT replaced by a proprietary notice.
- `package.json`: licence `UNLICENSED`, `private: true`, restricted publish access.
- `README.md`: licence line and wording written for the owner's own projects, not a public repository.

## Prompts, rules and workflows changed or generalised

None. No prompt (`factory/.sandcastle/prompts/*`), rule (`factory/OWNER_RULES.md`) or workflow in the tree named the owner, the Rider app, its Riders or its screens, so none was edited. Vendor names (Vercel, Clerk) are generic deployment and identity vendors and stay.

## Remaining names, allowed in `factory.settings.json` `treeReview.allowed`

Only `ownerRules.test.mjs`, which tests that a project-only rule stays with the project and out of the factory rules. It has a recorded reason. The owner login and the glossary baseline no longer appear in the tree: tests use a placeholder login and the tree carries a neutral baseline.

## Moved to the project layer (#853, parent #804)

The factory holds mechanisms only; every fact about the app comes from `factory.settings.json` or a file it points at. Each moved file is classed `project` in `scripts/factory/manifest.json`.

| Moved                                                                                                                                             | Why                                              | Now                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------- |
| Core-package boundary check (`boundaries.mjs`)                                                                                                    | named the app's package and layout               | `scripts/checks/coreBoundaries.mjs`                                             |
| Glossary and spacing checks (`checks.mjs`)                                                                                                        | assumed the app's glossary format and token file | `scripts/checks/glossaryChecks.mjs`, wired in `scripts/checks/projectLayer.mjs` |
| Unsafe-cast baseline (`unsafe-baseline.txt`, about 420 lines)                                                                                     | named the app's own files                        | `scripts/checks/unsafe-baseline.txt`                                            |
| Storage inventory check (`storageRules.mjs`)                                                                                                      | named the app's storage keys                     | `scripts/checks/storageRules.mjs`                                               |
| Dependency audit exceptions                                                                                                                       | the app's advisories                             | `scripts/ci/audit-exceptions.json`, path in `audit.exceptions`                  |
| Hosting and sign-in door patterns                                                                                                                 | the app's vendors                                | `door.oneWay` in the config; generic rules stay in `door.mjs`                   |
| `.vercel` in the runner's ignore list                                                                                                             | the app's host                                   | `ignoredDirs` in the config                                                     |
| Port folder, docs folders, extra factory areas and paths                                                                                          | the app's layout                                 | `port.dir`, `docFolders`, `factoryAreas`, `scope.factoryPaths`                  |
| Tests of the app's own data, vendors and wiring (owner rules split, Port data, door decisions, live check removal, knip config, audit exceptions) | used the app as sample data                      | `scripts/` project tests; factory tests use neutral names                       |

The runner loads the project's checks from `projectChecks` in the config and takes ledger names, baseline writers and ignored folders from there.

`footprint.mjs` replaces the hand-written name list for this class of leak: it derives the app's top-level folders, workspace package names and the vendors in the config from the repository, and `factory-footprint` (and the rehearsal, on the built tree) fail if any factory file mentions one.

## Owner confirmation

- [ ] Owner confirms this review before the push (a `ready-for-human` step; not yet confirmed).
