# TASK

The full browser test suite failed on the current branch, run as CI runs it (4 shards in parallel). Fix the cause so the whole suite passes, and commit the fix.

Failure output:

{{FAILURES}}

Fix the code or the test, whichever is wrong. Never skip, delete or weaken a test to make it pass. Run the failing spec files with `E2E_REUSE_BUILD=1 pnpm exec playwright test <spec files>` after `pnpm build`, run `pnpm check`, then make one commit starting with `RALPH:`. Do not push.
