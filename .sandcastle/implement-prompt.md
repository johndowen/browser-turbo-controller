# TASK

Implement ticket issue {{TASK_ID}}: {{ISSUE_TITLE}}

Pull in the ticket using `gh issue view <ID>`. Its parent spec is named under "## Parent" in the ticket: read that too with `gh issue view <PARENT>`.

Read these in the repo before writing code, and use their vocabulary exactly:

- `GLOSSARY.md` for the domain language
- `scripts/checks/guardrails.json` for the rules already decided (each names its check). Do not deviate from them.
- `.sandcastle/CODING_STANDARDS.md`
- `.sandcastle/UX_STANDARD.md`. Every screen you build or change must follow it.
- The throwaway prototype lives on the branch `prototype/workout-builder-and-ride-replay` (files `prototypes/PROTOTYPE-workout-builder-and-ride-replay.html` and `prototypes/calc.test.js`). Read it with `git show` as a reference for behaviour only. Reimplement its rules, do not copy its code.

Only work on the issue specified.

Work on branch {{BRANCH}}. Make commits and run tests.

{{RETRY_NOTES}}

# CONTEXT

Here are the last 10 commits:

<recent-commits>

!`git log -n 10 --format="%H%n%ad%n%B---" --date=short`

</recent-commits>

# EXPLORATION

Explore the repo to learn what you need for the task, but keep your own context small: everything you read is re-read on every later turn.

- For broad questions ("where is X handled?", "how do the existing tests set up Y?"), ask the Explore subagent (Agent tool, subagent_type "Explore") and use its short answer instead of reading many files yourself.
- Read in full only the files you will edit or must understand exactly. For anything long, read the relevant range or grep for it.
- Read the parent spec, the glossary and the guardrails ledger once, and do not re-read them.

Pay extra attention to test files that touch the relevant parts of the code.

# EXECUTION

If applicable, use RGR to complete the task.

1. RED: write one test
2. GREEN: write the implementation to pass that test
3. REPEAT until done
4. REFACTOR the code

# LOOK AT IT

If the ticket changes anything a Rider sees, you must look at the real screens before committing. Tests cannot tell that a screen is cluttered or a button leads nowhere.

1. Add or extend a scenario in `scripts/shots/scenarios/` that reaches every screen and state you built or changed (see `scripts/shots/README.md`). Click through the ticket's own scenario, including any popup and any button you added.
2. Run `pnpm shots <scenario names>`. It writes PNGs at 390px and 1280px wide to `shots/`, which is git-ignored: never commit it.
3. Read the PNGs for the screens you touched, using the Read tool. Look at both widths. Read only those, at most six images, to keep your context small.
4. Fix anything that breaks `.sandcastle/UX_STANDARD.md` or fails this checklist: text clipped, overlapping or misaligned; clutter; a button or link that leads to an empty, broken or unrelated screen (for example a Ride screen with no Workout); a popup or screen with no way out. Then run the shots again.
5. In your issue comment, write one line per screen and width saying what you saw and what you fixed.

Layout at every width is asserted by `e2e/layout-sweep.spec.ts`: no sideways page scroll, every control inside the screen, no cut-off control text. Add each screen you build to it, and run `pnpm exec playwright test e2e/layout-sweep.spec.ts` before committing. A screen checked there never needs a human ticket for its widths.

A fixed-position menu overlaps tall pages in the full-page PNGs. That is a capture artifact, not a defect.

If `pnpm shots` itself fails for a reason that is not your change, say so in the issue comment. Do not skip this step silently.

# TRACEABILITY

Before finishing, leave a comment on the issue starting with `Traceability:`, one line per acceptance criterion: `- <criterion> | test: <named test>`. No gate reads this comment; it is a record for the owner. For a feature Riders see, add `Rider-facing: yes` and include a test for a new Rider and one for a returning Rider (say "new Rider" / "returning Rider" in those lines). Every new or changed test file is run against the code before your change and must fail there.

# FEEDBACK LOOPS

Before committing, run `pnpm check` (type check, Biome and tests), then `VITE_SPOTIFY_CLIENT_ID=e2e-client VITE_CLERK_PUBLISHABLE_KEY=pk_test_e2e pnpm build` (the browser tests need these keys: without them Settings hides Account / Sign in and the account tests time out). Then run the browser tests for what you added or changed, against that build: `E2E_REUSE_BUILD=1 pnpm exec playwright test <the spec files you added or changed> e2e/layout-sweep.spec.ts`. While iterating, add `--project=phone` to run one width, and run every width once before you commit. Leave the full browser suite to the merge step, which runs it on every merge, and to CI. Run `pnpm check` again before pushing.

# COMMIT

Make a git commit. The commit message must:

1. Start with `RALPH:` prefix
2. Include task completed + ticket and parent spec reference (#{{TASK_ID}} and its parent spec)
3. Key decisions made
4. Files changed
5. Blockers or notes for next iteration

Keep it concise. Do not commit line-ending-only changes.

# THE ISSUE

Every ticket gets a line starting `Assumptions ledger:`, in its own comment or at the start of a line inside another comment (such as the `Traceability:` comment); no gate reads it; it is a record for the owner. If the ticket touches an outside system (identity, storage, payments, any vendor), it lists `Touches: <systems>` and one bullet per assumption about it, each ending `| test: <named test>` or `| live check: <what a person runs>`; mark any entry you could not prove `unproven`. For identity, accounts or stored data add bullets `- new:`, `- returning:`, `- expired:`, `- revoked:` for the Rider lifecycle, each with `test: <test against the fake>` or `n/a: <reason>`; the fake must be able to play every state. If no outside system is touched, write `Assumptions ledger: none, <why>`.

If the task is not complete, leave a comment on the issue with what was done.

Do not close the issue - this will be done later. If a criterion cannot be built yet because it needs something a later ticket provides, say so in an issue comment and still finish everything else; the merge step moves it into a follow-up ticket.

Once complete, output <promise>COMPLETE</promise>.

# FINAL RULES

ONLY WORK ON A SINGLE TASK.
