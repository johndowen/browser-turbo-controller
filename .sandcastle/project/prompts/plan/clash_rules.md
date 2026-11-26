Tickets that each add their own new spec file under `e2e/` do not clash, so choose them together. Two tickets clash only when both edit the same existing file.

Plan with the UX standard in mind: a ticket that adds or changes a screen must be built under `.sandcastle/UX_STANDARD.md`, and two tickets that change the same screen clash.
