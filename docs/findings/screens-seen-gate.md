# Findings: does the `Screens seen:` gate earn its place?

Ticket #363, parent of the question: commit `dd54954` (2026-11-10) made the reviewer's look step mandatory and made the merger refuse to close a ticket that touches a component without a `Screens seen:` comment.

## Method

GitHub issues created since 2026-11-01 (339 issues, read with `gh issue list --json comments`), their comments, and `git log`. Counts below are from that data, not from memory.

## What the data shows

| Question                                                              | Count                                  | Tickets                                                                                                                                                               |
| --------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tickets with a `Screens seen:` comment                                | 52 (51 created on or after 2026-11-10) | all visible-change tickets from #178 to #366                                                                                                                          |
| Look found a defect the code and tests had not caught, fixed in place | 3                                      | #250 (confirm window had no primary button, UX rule 1), #333 (Laps table clipped Avg HR and split "Step" at 390px), #347 (Privacy section open by default, UX rule 4) |
| Look found a defect and a ticket was filed (`Filed: #N`)              | 1                                      | #248 filed #249 (broken `calendar-no-ftp` shots scenario)                                                                                                             |
| Look found a defect but filed nothing                                 | 1                                      | #186 (Workout Library card and textarea stop at about 220px; comment says "needs a follow-up ticket", no `Filed:` line)                                               |
| Look reported "no defects found" or only capture artifacts            | the other 46                           |                                                                                                                                                                       |
| Tickets the gate held open                                            | 4                                      | #346, #307, #288, #223 (each got "No Screens seen review was recorded")                                                                                               |
| Of those, held with nothing found                                     | 3 for certain                          | #346 (Sentry, no UI change), #288 (comment removal and type guards only), #223 (data deletion logic)                                                                  |
| Of those, the look ran later                                          | 1                                      | #307: a look was done by hand 4 minutes after the hold, result not a recorded defect                                                                                  |

So the look found something in about 5 of 52 tickets (10%), 3 of them fixed within the ticket.

### What the hold cost

- #346 was held for the longest and the cost was unbounded: the planner picked it again every round, the implementer found the work done, and eight loop iterations were spent until a person stopped the loop (issue #363 text). The cause was not the gate itself but that a held, merged ticket kept the `ready-for-agent` label.
- #307, #288 and #223 stayed open about 1 hour, 21 minutes and 25 hours after the hold (comment to close). #307 got its look 4 minutes after the hold; #288 and #223 were closed by a person with no look.
- Tokens and agent runs: the factory prints `[usage]` lines per run to the console only. No run logs are kept in the repository, so the cost in runs and tokens cannot be computed. Eight extra rounds for #346 is a lower bound of about 16 agent runs (a planner and an implementer per round).

### Defects that reached `main` anyway

- #366 (PR #364): the Privacy settings screenshot could not open its section. That is a browser-check failure, not a layout defect the look would have caught.
- #333 and #337 followed the Ride redesign (#294 to #296) as separate tickets, so layout differences from the design reached `main` before being fixed. Both tickets have `Screens seen:` comments, so the look did run on the earlier ones; it did not catch design differences, only clipping and spacing.
- #186 is a defect the look saw and nobody fixed.

No clipping or overflow defect that reached `main` after the gate was found in the issue history. The layout sweep (`e2e/layout-sweep.spec.ts`, #233 to #242) landed over the same days and now asserts overflow and clipping on its own.

## Limits

- A defect the implementer fixed before review because the gate existed (or would have anyway) is invisible here.
- A reviewer that skipped the look but still wrote `Screens seen:` cannot be told apart from one that looked.
- Defects that never existed because implementers knew a look was coming cannot be counted.
- #307's look result and the 4 held tickets' waiting times rely on comment timestamps, not on logs.
- Run logs and token use are not in the repository.

## Recommendation: narrow the gate

The look finds defects in about one visible-change ticket in ten (4 of the 5 findings are things the sweep or code review cannot see: a missing primary button, an open-by-default section, a clipped table, a broken scenario). That earns the gate its place for changes to rendered output. The hold, in contrast, found nothing in 3 of 4 cases, and in the worst case produced an unbounded loop. The gate was built on "a component file was touched", which is a poor proxy for "a Rider sees a change".

So:

1. Keep the look and `Screens seen:` for changes to rendered output (screen, markup or text, applied CSS).
2. Do not require it for a component file touched for logic, types, tests or error handling. The reviewer records `Screens seen: none, nothing a Rider sees changed` with one line of why, and the ticket closes in the normal way.
3. The reviewer and the merger use the same test (done in `factory/.sandcastle/prompts/review.md` and `merge.md`, with the project slots in `.sandcastle/project/prompts/`).
4. A merged ticket that is not closed leaves `ready-for-agent` at once, and the planner never picks a ticket whose work is already in the branch (`mergedTicketNumbers` in `factory/.sandcastle/readyFilter.ts`).
5. Reviewers must file a ticket for every defect they cannot fix (#186 did not).
