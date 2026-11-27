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

[[slot:standards]]

[[slot:look_at_app]]

**A correction becomes a check.** When you reject work or find a defect that a rule would have prevented, do not answer with one more sentence in a prompt or standards file. The outcome is a mechanical check (in `pnpm check:repo`, the lint, a test or the secret scan) recorded in `scripts/checks/guardrails.json`, or, only when a machine truly cannot enforce it, a `prose` ledger entry with a one-line reason and the incident or ticket. Any follow-up ticket you file for such a correction asks for that check or entry, never for a prompt edit, and carries the `guardrail` label (`gh issue create --label ready-for-agent --label guardrail --assignee @me ...`). Apply `guardrail` to every ticket whose outcome is a new check or a ledger entry.

8. **Preserve functionality**: Never change what the code does - only how it does it. The one exception is fixing a defect you found in step 7. All original features, outputs, and behaviors must remain intact.

# EXECUTION

If you find improvements to make:

1. Make the changes directly on this branch
2. Run `pnpm check` (type check, Biome and tests) and fix anything it reports
3. Commit describing the refinements

If the code is already clean and well-structured, do nothing.

Once complete, output <promise>COMPLETE</promise>.
