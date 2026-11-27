# ISSUES

These are the open tickets labelled `ready-for-agent` whose blocking tickets are all closed. Spec issues (titled "Spec: ...") are parents, not tickets, and are excluded.

<issues-json>

!`bash factory/.sandcastle/ready-issues.sh`

</issues-json>

Blocking is taken from GitHub's native "blocked by" links, so every issue above is already unblocked by the ticket graph.

# TASK

Choose which of the issues above can be worked in parallel right now. Each is already unblocked by the ticket graph, so the remaining question is whether two of them would collide.

An issue B is **blocked by** issue A if:

- B requires code or infrastructure that A introduces
- B and A modify overlapping files or modules, making concurrent work likely to produce merge conflicts
- B's requirements depend on a decision or API shape that A will establish

Drop an issue from this round if it would clash with another chosen issue, and prefer the one with the lower ticket number (its title begins with the ticket number).

For each unblocked issue, assign a branch name using the exact format `sandcastle/issue-{id}` (no slug or other suffix). This must be deterministic so that re-planning the same issue always produces the same branch name and accumulated progress is preserved.

Tickets that each add their own new spec file under `e2e/` do not clash, so choose them together. Two tickets clash only when both edit the same existing file.

Plan with the UX standard in mind: a ticket that adds or changes a screen must be built under `.sandcastle/UX_STANDARD.md`, and two tickets that change the same screen clash.

A ticket raised from a correction (something an agent got wrong and was told to fix) asks for a mechanical check in `pnpm check:repo`, the lint, a test or the secret scan, recorded in `scripts/checks/guardrails.json`, or a `prose` ledger entry with a reason a machine cannot enforce it. It never asks for a prompt edit. Such tickets carry the `guardrail` label; treat two of them as clashing when both edit the ledger.

# OUTPUT

Output your plan as a JSON object wrapped in `<plan>` tags:

<plan>
{"issues": [{"id": "42", "title": "Fix auth bug", "branch": "sandcastle/issue-42"}]}
</plan>

Include only issues that are safe to run in parallel this round.

Always emit the `<plan>` tags, even when there is nothing to do. If there are no issues to work on at all, output `<plan>{"issues": []}</plan>` so the run can exit cleanly.
