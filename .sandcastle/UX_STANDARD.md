# UX Standard

Every screen must keep the Rider guided and the screen uncluttered. Each rule below is checkable by looking at the screen or its markup.

## Rules

1. **One primary action per screen.** Exactly one control is styled as the primary button. Every other control is visibly secondary.
2. **No long explanatory text.** No paragraph of explanation is longer than two lines at the widest layout. Longer text goes to a first-use hint (shown once, dismissible) or to Help.
3. **Technical detail behind a disclosure.** Raw values, identifiers, protocol or device detail and diagnostics are hidden inside a disclosure (collapsed by default) and are never shown in the main flow.
4. **Settings in collapsible sections.** Settings groups each sit in their own collapsible section, collapsed by default except the one being edited.
5. **Layout.**
   - On a phone width the screen is a single column.
   - On a desktop the content keeps the existing capped width.
   - No side-by-side panes anywhere, except the Workout list beside its detail.
6. **Empty states.** Every empty state names the screen's purpose in one short sentence and offers exactly one next action.
7. **Use the component catalogue.** Build screens from the catalogue components (Button, Card, Chip, FilterBar, PageHeader, Dialog, EmptyState, StatPill; see `packages/web/src/components.tsx` and the page at `#catalogue`). Do not invent a button, chip, card or header pattern for one screen: add a new component to the catalogue first, with every state shown on the catalogue page.

## Keyboard and focus

- Every control can be reached and operated with the keyboard alone, in a logical tab order.
- Every focused control shows a visible focus indicator. Never remove the outline without replacing it with an equally visible one.
- Disclosures and collapsible sections toggle with Enter or Space.

## Navigation

- On a desktop (1024px and wider) every screen has a fixed left sidebar: the app mark and name, a TRAINING group of Workouts, Calendar, Fitness, Devices and Settings, and a footer with Help & support. The current entry is filled with an accent marker.
- On a phone and tablet the floating bottom menu is the navigation instead (no sidebar, no History entry).
- The Ride screen shows the sidebar with every entry disabled (native-disabled, so keyboard and Remote skip them) and no bottom menu. Its only exits are Back to library, browser Back and Remote Back, each confirming first while a Ride is in progress.
- Entries are native buttons, reachable by keyboard and Remote in reading order, with a visible focus ring.

## Applying it

- The plan, implement and review prompts require following this standard.
- Review rejects any change that breaks a rule above: send it back with the rule number named.
