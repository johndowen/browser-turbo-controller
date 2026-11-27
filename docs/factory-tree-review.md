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

## Owner confirmation

- [ ] Owner confirms this review before the push (a `ready-for-human` step; not yet confirmed).
