# Owner rules and where they live

The local memory folder for this project held no rules when this report was written. Every rule the owner gave is recorded here, so nothing lives only in an agent's session memory.

| Rule                                                                                                                                                                                   | Lives in               | Enforced by                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------- |
| The owner plans feature specs; the factory agent runs hardening, gardening, logging and spec housekeeping                                                                              | CLAUDE.md, Owner rules | prose entry in `scripts/checks/guardrails.json`         |
| A factory agent ships and merges a pull request without asking once CI is green, one-way and two-way doors alike, and brings the owner human checks and feature decisions in one batch | CLAUDE.md, Owner rules | prose entry; the Door is validated by `pr-body`         |
| Tickets are named by number and title when talking to the owner                                                                                                                        | CLAUDE.md, Owner rules | prose entry                                             |
| After a Ride is uploaded, the app never reads its Ride File; everything comes from the database                                                                                        | CLAUDE.md, Owner rules | check `data-layer`                                      |
| No code comments                                                                                                                                                                       | CLAUDE.md, Owner rules | check `comments`                                        |
| No ADR folder; nothing points at an ADR                                                                                                                                                | CLAUDE.md, Owner rules | checks `no-adr-folder` and `adr-mentions`               |
| The factory only labels tickets assigned to its own developer                                                                                                                          | CLAUDE.md, Owner rules | check `ready-assignee`                                  |
| Every screen follows Vercel's Web Interface Guidelines; the earlier design rules are retired                                                                                           | CLAUDE.md, Owner rules | prose entry                                             |
| Never deploy a dev tool with the app: the deploy job holds only built files and wrangler, and `dependencies` hold no dev tool                                                          | CLAUDE.md, Owner rules | checks `deploy-install` and `dev-tools-in-dependencies` |
| Only allow-listed ride numbers from Riders who opted in go to a model on Cloudflare                                                                                                    | CLAUDE.md, Owner rules | check `unit-tests` (`debriefModel1872.test.ts`)         |

`pnpm check:repo` also fails when a prose entry's name is missing from CLAUDE.md.
