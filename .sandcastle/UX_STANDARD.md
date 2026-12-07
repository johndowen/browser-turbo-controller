# UX Standard

Every screen follows Vercel's Web Interface Guidelines and nothing else. Source: https://vercel.com/design/guidelines and https://github.com/vercel-labs/web-interface-guidelines (MIT licence). The checklist below is written in our own words. Vercel's brand copy rules (Title Case headings, "&" for "and") are not part of it. Review rejects any change that breaks an item, naming the item.

## Interactions

- Keyboard works everywhere, following the WAI-ARIA patterns.
- Every focusable element shows a visible focus ring using `:focus-visible`; groups use `:focus-within`. A focus ring is never hidden under a sticky bar or overlay.
- Manage focus: trap it in dialogs, move it in, and return it on close.
- Hit targets are at least 24 px, and at least 44 px on mobile.
- Mobile input text is at least 16 px. Never disable zoom.
- Inputs keep their focus and value after hydration. Never block paste.
- A loading button shows an indicator and keeps its label.
- Spinners and skeletons wait 150–300 ms before showing, and once shown stay for at least 300–500 ms.
- State that matters lives in the URL, so refresh, share and Back/Forward work.
- Optimistic updates roll back or offer Undo on failure.
- Menu items that open a follow-up end with "…".
- Destructive actions confirm or offer Undo.
- Controls set `touch-action: manipulation`.
- Tooltips delay the first one, not its peers.
- Dialogs and drawers set `overscroll-behavior: contain`.
- Back/Forward restores scroll position.
- Autofocus one primary input, on desktop only.
- No dead zones between or inside controls.
- Every drag or swipe has a click or keyboard alternative.
- Navigation uses links, not buttons.
- Toasts and inline validation use polite `aria-live`.

## Animations

- Honour `prefers-reduced-motion`.
- Prefer CSS over script.
- Animate only transform and opacity.
- Animate only to show cause and effect.
- Easing fits the change.
- Animations are interruptible.
- No autoplay except muted, non-essential loops; motion longer than 5 seconds can be paused.
- Set the transform origin where the motion starts.
- Never use `transition: all`.

## Layout

- Alignment is deliberate: grid, baseline, edge or optical centre, with ±1 px optical fixes.
- Text-and-icon pairs are balanced.
- Check phone, laptop and ultra-wide widths.
- Respect safe-area insets.
- No stray scrollbars.
- Prefer flex, grid and intrinsic sizes over measuring in script.

## Content

- Inline help comes before tooltips.
- Skeletons match the final layout.
- The page title names the current screen.
- No dead ends.
- Design empty, sparse, dense and error states.
- Use tabular numbers wherever numbers are compared or update live.
- Status is never shown by colour alone.
- Icon-only controls have accessible names.
- Use "…", not "...".
- Headings are in order, with a "Skip to content" link.
- Layouts cope with both short and very long text.
- Dates and numbers follow the Rider's locale.
- Use semantic elements before ARIA.
- Put a non-breaking space between a number and its unit.

## Forms

- Enter submits a single-field form.
- Every control has a label that focuses it.
- Submit stays enabled until sending starts, then shows progress.
- Errors sit next to their field, and the first error gets focus.
- Use the correct `type`, `inputmode` and `autocomplete`.
- No spellcheck on codes and emails.
- Placeholders end with "…".
- Warn before leaving unsaved changes.
- Trim pasted whitespace.

## Performance

- Keep re-renders low.
- Batch DOM reads and writes.
- Writes to the server finish in under 500 ms.
- Virtualise long lists, or use `content-visibility: auto`.
- Images have explicit sizes; only above-the-fold images preload.
- Preconnect to font and API origins.
- Long work moves to a Web Worker.
- Test on a throttled CPU and network, and in Safari.

## Design

- Shadows are layered (at least two layers) with semi-transparent borders.
- A child's corner radius is no larger than its parent's.
- Hover, active and focus states have more contrast than rest.
- Chart colours are colour-blind-safe.
- `<meta name="theme-color">` matches the background, and `color-scheme: dark` is set in the dark theme.
