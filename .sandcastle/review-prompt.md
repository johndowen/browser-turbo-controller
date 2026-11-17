# TASK

Review the code changes on branch `{{BRANCH}}` and improve code clarity, consistency, and maintainability while preserving exact functionality.

# CONTEXT

## Branch diff

!`git diff {{TARGET_BRANCH}}...{{BRANCH}}`

## Commits on this branch

!`git log {{TARGET_BRANCH}}..{{BRANCH}} --oneline`

# REVIEW PROCESS

1. **Understand the change**: Read the diff and commits above to understand the intent.

2. **Analyze for improvements**: Look for opportunities to:
   - Reduce unnecessary complexity and nesting
   - Eliminate redundant code and abstractions
   - Improve readability through clear variable and function names
   - Consolidate related logic
   - Remove every comment (tool directives excepted); `pnpm check` rejects them
   - Avoid nested ternary operators - prefer switch statements or if/else chains
   - Choose clarity over brevity - explicit code is often better than overly compact code

3. **Check correctness**:
   - Does the implementation match the intent? Are edge cases handled?
   - Are new/changed behaviours covered by tests?
   - Are there unsafe casts, `any` types, or unchecked assumptions?
   - Does the change introduce injection vulnerabilities, credential leaks, or other security issues?

4. **Maintain balance**: Avoid over-simplification that could:
   - Reduce code clarity or maintainability
   - Create overly clever solutions that are hard to understand
   - Combine too many concerns into single functions or components
   - Remove helpful abstractions that improve code organization
   - Make the code harder to debug or extend

5. **Apply project standards**: Follow the coding standards defined in @.sandcastle/CODING_STANDARDS.md

6. **Check the UX standard**: Any screen added or changed must follow @.sandcastle/UX_STANDARD.md. Reject work that breaks a rule: fix the breach, naming the rule number in the commit message.

7. **Look at the app (mandatory)**: This step is never skipped. If the diff changes what a Rider sees (rendered output: a screen, a component's markup or text, or CSS that is applied; the merger uses this same test), do not trust the code alone, and do not decide that your own refinements are too small to look at. Run `pnpm shots` for the scenarios covering the touched screens (the implementer added or extended them in `scripts/shots/scenarios/`), then read those PNGs with the Read tool at both 390px and 1280px wide: at most six images. `shots/` is git-ignored, never commit it. Fail the work, and fix it directly where you can, if any of these is true:
   - text is clipped, overlapping or misaligned, or the screen is cluttered against the UX standard (name the rule number)
   - content does not fill its container: a graph, image or row stops short and hugs one side, leaves a large empty area beside it, or is needlessly small
   - spacing, alignment or sizes are uneven between cards or rows that should match
   - a button or link leads to an empty, broken or unrelated screen, such as a Ride screen with no Workout
   - a screen or popup has no way out (a close control, Escape and the menu)
   - the Rider is blocked from reaching other screens by onboarding or setup
   - a screen the diff adds or changes is missing from `e2e/layout-sweep.spec.ts`, or `pnpm exec playwright test e2e/layout-sweep.spec.ts` fails. Add the screen to the sweep and fix what it reports. A width or overflow problem the sweep can catch is fixed in this ticket and never filed as a human ticket.

   A fixed-position menu overlapping tall pages is a capture artifact, not a defect. If you find a defect you cannot fix inside this ticket, file it yourself: `gh issue create --label ready-for-agent --assignee @me --title "<what is wrong>"` with a body stating what and where (screen, width, file), and a "## Parent" naming this ticket's parent spec. `@me` is the developer this factory runs for. Use `ready-for-human` only for what a person alone can judge, only while that developer has fewer than 8 open (`gh issue list --label ready-for-human --assignee @me --state open --json number --jq length`), labelled `P1` to `P3`; at 8 or more, add it as a comment on the closest of their open `ready-for-human` tickets instead. Never leave "needs a follow-up ticket" in a comment without creating it.

   Always finish by leaving one comment on the issue that starts with the exact words `Screens seen:` followed by a line per screen and width saying what you saw, including whether content fills its container, and the number of every ticket you filed (`Filed: #N`). Screenshots cannot be attached from the command line, so describe them. A diff that changes what a Rider sees and has no `Screens seen:` comment is not complete. A diff that touches a component file but changes nothing a Rider sees (logic, types, tests, error handling) needs no look: leave one comment starting with `Screens seen: none, nothing a Rider sees changed` and one line saying why, so the merger can close the ticket. If you could not run `pnpm shots`, say so in that comment and why, and do not output the completion promise.

   **A correction becomes a check.** When you reject work or find a defect that a rule would have prevented, do not answer with one more sentence in a prompt or standards file. The outcome is a mechanical check (in `pnpm check:repo`, the lint, a test or the secret scan) recorded in `scripts/checks/guardrails.json`, or, only when a machine truly cannot enforce it, a `prose` ledger entry with a one-line reason and the incident or ticket. Any follow-up ticket you file for such a correction asks for that check or entry, never for a prompt edit, and carries the `guardrail` label (`gh issue create --label ready-for-agent --label guardrail --assignee @me ...`). Apply `guardrail` to every ticket whose outcome is a new check or a ledger entry.

8. **Preserve functionality**: Never change what the code does - only how it does it. The one exception is fixing a defect you found in step 7. All original features, outputs, and behaviors must remain intact.

# EXECUTION

If you find improvements to make:

1. Make the changes directly on this branch
2. Run `pnpm check` (type check, Biome and tests) and fix anything it reports
3. Commit describing the refinements

If the code is already clean and well-structured, do nothing.

Once complete, output <promise>COMPLETE</promise>.
