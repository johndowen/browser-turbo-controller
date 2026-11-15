# Security tickets have one named owner and their own factory lane

This extends ADR 0015. The scheduled gardener run files tickets for vulnerable dependencies, and other security work (headers, pinned Actions and so on) arrives the same way. Those tickets need an owner and a path to `main` that keeps what ADR 0015 protects: two factories never pick up the same ticket, work lands on the right branch, each developer has their own human queue, and the owner of every ticket is visible.

## Decision

- **One named security owner.** Every ticket labelled `security` belongs to the security owner. The owner is named in `factory.settings.json` at the repo root, in the field `securityOwner` (a GitHub login). It starts as `johndowen`. Handing over is a one-line change to that file. There is no backup owner.
- **A missing or invalid owner is an error, never a fallback.** If `securityOwner` is absent, empty or not a GitHub login, `pnpm check:repo` fails, and anything that reads the setting (`readSecurityOwner` in `scripts/factory/settings.mjs`) stops with a clear message. It never assigns someone else and never leaves a ticket unassigned.
- **The `security` label marks the lane.** Any ticket carrying it, whoever files it and whatever it is about, goes to the security lane. Security tickets are separated by label, not by being unassigned.
- **Code keeps the lanes apart.** The default factory filter is `assignee:@me -label:security`, so a feature factory never picks up security tickets. The security lane sets `FACTORY_FILTER=assignee:@me label:security`. Preflight stops with a `preflight:` line when the filter and branch disagree: a filter that could match `security` tickets on a `feature/*` branch, or one that could match non-security tickets on a `security/*` branch.
- **One branch per batch.** The security owner works each batch on a fresh `security/<name>` branch off `main`, made with `scripts/new-worktree.sh security/<name>`, shipped with `ship` and a pull request like any feature (ADR 0011), and discarded once merged. `new-worktree.sh` uses one worktree path (`../browser-turbo-controller-wt`), so a developer switches between the lanes rather than holding both.
- **Still one factory per developer at a time.** The security factory runs between features. The rule that only the current feature's tickets may be `ready-for-agent` and assigned to a developer has an exception for `security` tickets.
- **One human queue per developer.** Security `ready-for-human` tickets count against the owner's limit of 8 (`humanLimit`), as in ADR 0015.

## Considered options

- **Unassigned tickets with a `no:assignee` filter.** The owner would be invisible, and any agent filter that forgot `no:assignee` would pick them up.
- **Assigning to whoever files them.** The gardener runs as one account, so every security ticket would land on one person by accident, not by decision.
- **A backup owner.** Two people could hold the same ticket's lane, which is what the single owner prevents.
- **A GitHub repository variable for the owner.** Hidden from review, absent from clones and not changed through a pull request.
- **A long-lived `fix/security` branch.** It drifts from `main` and collects unrelated work. A fresh branch per batch stays small.
- **A separate security human quota.** A second queue to watch, and a developer's limit would no longer mean one thing.

## Consequences

- Handing over the security lane is one line in `factory.settings.json`, reviewed in a pull request.
- A developer cannot hold a feature worktree and a security worktree at once. They finish or park one, then switch.
- Security `ready-for-human` tickets share the owner's 8 slots, so feature checks can crowd out security ones, and the other way round.
- A filter set by hand can no longer silently cross lanes: preflight refuses it.
