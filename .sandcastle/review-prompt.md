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
   - Remove unnecessary comments that describe obvious code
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

7. **Look at the app**: If the diff adds or changes anything a Rider sees, do not trust the code alone. Run `pnpm shots` for the scenarios covering the touched screens (the implementer added or extended them in `scripts/shots/scenarios/`), then read those PNGs with the Read tool at both 390px and 1280px wide: at most six images. `shots/` is git-ignored, never commit it. Fail the work, and fix it directly where you can, if any of these is true:
   - text is clipped, overlapping or misaligned, or the screen is cluttered against the UX standard (name the rule number)
   - a button or link leads to an empty, broken or unrelated screen, such as a Ride screen with no Workout
   - a screen or popup has no way out (a close control, Escape and the menu)
   - the Rider is blocked from reaching other screens by onboarding or setup
     A fixed-position menu overlapping tall pages is a capture artifact, not a defect. If you find a defect you cannot fix inside this ticket, leave a comment on the issue saying what and where.
     Then leave one comment on the issue with a line per screen and width saying what you saw. Screenshots cannot be attached from the command line, so describe them.

8. **Preserve functionality**: Never change what the code does - only how it does it. The one exception is fixing a defect you found in step 7. All original features, outputs, and behaviors must remain intact.

# EXECUTION

If you find improvements to make:

1. Make the changes directly on this branch
2. Run `pnpm check` (type check, Biome and tests) and fix anything it reports
3. Commit describing the refinements

If the code is already clean and well-structured, do nothing.

Once complete, output <promise>COMPLETE</promise>.
