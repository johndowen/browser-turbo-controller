# TASK

Merge the following branches into the current branch:

{{BRANCHES}}

For each branch:

1. Run `git merge <branch> --no-edit`
2. If there are merge conflicts, resolve them intelligently by reading both sides and choosing the correct resolution
3. After resolving conflicts, run `pnpm check` to verify everything works
4. If tests fail, fix the issues before proceeding to the next branch
5. If two branches changed `pnpm-lock.yaml`, regenerate it with `pnpm install` rather than hand-merging it, and make sure it is committed and in sync with the package.json files.

After all branches are merged, run `pnpm build` and then `pnpm test:e2e` once. The full browser suite is the safety net for the whole round, so run it here and not after each branch. Fix what fails, then make a single commit summarizing the merge.

# CLOSE ISSUES

For each branch that was merged, read the issue with `gh issue view <ID> --comments`. If the merged change touches anything a Rider sees (CSS, components or screens), the issue must have a comment starting with `Screens seen:`. If it has none, do not close it: leave it open and comment `No Screens seen review was recorded, so this was not verified by looking.` so the next run looks at it.

Close it only if every acceptance criterion is met by the merged code:

`gh issue close <ID> --comment "Completed by Sandcastle"`

If a criterion cannot be met yet (for example it needs a feature a later ticket builds, or a manual account step such as importing the repo into Vercel), do not close the issue. Run the check below instead.

# UNMET CRITERIA

Never close a ticket that has criteria not implemented. Move each unmet criterion into a new issue:

1. `gh issue create --title "<ticket number>b: <what remains>" --label <label> --assignee @me` with a "## Parent" naming the same parent spec as the original ticket, a short "What to build" and the moved criteria. `@me` is the developer this factory runs for, so the new ticket stays in their queue. Use `--label ready-for-human` only when what remains can only be done by a person (trying real hardware, or judging whether something looks right, which no check can decide), and only while that developer has fewer than 8 open: count them with `gh issue list --label ready-for-human --assignee @me --state open --json number --jq length`. At 8 or more, create no new one. Add the criterion as a comment on the closest of their open `ready-for-human` tickets, and name that ticket in your closing comment. Label every new human ticket `P1`, `P2` or `P3`. Overflow and clipping at phone and desktop widths are asserted by `e2e/layout-sweep.spec.ts`: add the screen there, and file no human ticket for its widths. Use `--label ready-for-agent` only when what remains is code or tests an agent can write.
2. Block the new issue on the ticket that makes it possible, and add it under that parent spec, using `gh api` (`repos/<repo>/issues/<n>/dependencies/blocked_by` and `repos/<repo>/issues/<parent>/sub_issues`, each with the other issue's database id from `gh api repos/<repo>/issues/<n> --jq .id`).
3. Close the original with a comment naming the new issue.

Here are all the issues:

{{ISSUES}}

Once you've merged everything you can, output <promise>COMPLETE</promise>.
