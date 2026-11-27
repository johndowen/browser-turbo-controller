# LOOK AT IT

If the ticket changes anything a Rider sees, you must look at the real screens before committing. Tests cannot tell that a screen is cluttered or a button leads nowhere.

1. Add or extend a scenario in `scripts/shots/scenarios/` that reaches every screen and state you built or changed (see `scripts/shots/README.md`). Click through the ticket's own scenario, including any popup and any button you added.
2. Run `pnpm shots <scenario names>`. It writes PNGs at 390px and 1280px wide to `shots/`, which is git-ignored: never commit it.
3. Read the PNGs for the screens you touched, using the Read tool. Look at both widths. Read only those, at most six images, to keep your context small.
4. Fix anything that breaks `.sandcastle/UX_STANDARD.md` or fails this checklist: text clipped, overlapping or misaligned; clutter; a button or link that leads to an empty, broken or unrelated screen (for example a Ride screen with no Workout); a popup or screen with no way out. Then run the shots again.
5. In your issue comment, write one line per screen and width saying what you saw and what you fixed.

Layout at every width is asserted by `e2e/layout-sweep.spec.ts`: no sideways page scroll, every control inside the screen, no cut-off control text. Add each screen you build to it, and run `pnpm exec playwright test e2e/layout-sweep.spec.ts` before committing. A screen checked there never needs a human ticket for its widths.

A fixed-position menu overlaps tall pages in the full-page PNGs. That is a capture artifact, not a defect.

If `pnpm shots` itself fails for a reason that is not your change, say so in the issue comment. Do not skip this step silently.
