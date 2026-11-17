# Owner rules and where they live

The local memory folder for this project held no rules when this report was written. Every rule the owner gave is recorded here, so nothing lives only in an agent's session memory.

| Rule                                                                                                                                                            | Lives in               | Enforced by                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------- |
| The owner plans feature specs; the factory agent runs hardening, gardening, logging and spec housekeeping                                                       | CLAUDE.md, Owner rules | prose entry in `scripts/checks/guardrails.json`      |
| A factory agent ships and merges a two-way-door pull request without asking and brings the owner one-way doors, human checks and feature decisions in one batch | CLAUDE.md, Owner rules | prose entry; the Door is validated by `pr-body`      |
| Tickets are named by number and title when talking to the owner                                                                                                 | CLAUDE.md, Owner rules | prose entry                                          |
| No code comments                                                                                                                                                | CLAUDE.md, Owner rules | check `comments`                                     |
| No new ADRs                                                                                                                                                     | CLAUDE.md, Owner rules | check `new-adrs` (`scripts/checks/adr-baseline.txt`) |
| The factory only labels tickets assigned to its own developer                                                                                                   | CLAUDE.md, Owner rules | check `ready-assignee`                               |

`pnpm check:repo` also fails when a prose entry's name is missing from CLAUDE.md.
