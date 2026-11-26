# TASK

Implement ticket issue {{TASK_ID}}: {{ISSUE_TITLE}}

Pull in the ticket using `gh issue view <ID>`. Its parent spec is named under "## Parent" in the ticket: read that too with `gh issue view <PARENT>`.

Read these in the repo before writing code, and use their vocabulary exactly:

[[slot:reading]]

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

[[slot:look]]

# TRACEABILITY

Before finishing, leave a comment on the issue starting with `Traceability:`, one line per acceptance criterion: `- <criterion> | test: <named test>`. No gate reads this comment; it is a record for the owner. [[slot:traceability]] Every new or changed test file is run against the code before your change and must fail there.

# FEEDBACK LOOPS

[[slot:feedback_loops]]

# COMMIT

Make a git commit. The commit message must:

1. Start with `RALPH:` prefix
2. Include task completed + ticket and parent spec reference (#{{TASK_ID}} and its parent spec)
3. Key decisions made
4. Files changed
5. Blockers or notes for next iteration

Keep it concise. Do not commit line-ending-only changes.

# THE ISSUE

Every ticket gets a line starting `Assumptions ledger:`, in its own comment or at the start of a line inside another comment (such as the `Traceability:` comment); no gate reads it; it is a record for the owner. If the ticket touches an outside system (identity, storage, payments, any vendor), it lists `Touches: <systems>` and one bullet per assumption about it, each ending `| test: <named test>` or `| live check: <what a person runs>`; mark any entry you could not prove `unproven`. [[slot:lifecycle]] If no outside system is touched, write `Assumptions ledger: none, <why>`.

If the task is not complete, leave a comment on the issue with what was done.

Do not close the issue - this will be done later. If a criterion cannot be built yet because it needs something a later ticket provides, say so in an issue comment and still finish everything else; the merge step moves it into a follow-up ticket.

Once complete, output <promise>COMPLETE</promise>.

# FINAL RULES

ONLY WORK ON A SINGLE TASK.
