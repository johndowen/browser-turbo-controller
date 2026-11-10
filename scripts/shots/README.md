# pnpm shots

`pnpm shots` builds the app, serves it, seeds `fixture.json` through the app's own
Settings restore, drives headless Chromium through every `scenarios/*.json` and saves
PNGs at 390px and 1280px wide into `shots/` (git-ignored). The clock is fixed at
2026-06-15 so runs are comparable. Only the simulated Turbo is used; no Bluetooth.

`pnpm shots workouts calendar` runs only the named scenarios.

A scenario is a JSON file; add a file to add a scenario, no code change:

```json
{ "seed": true, "steps": [{ "click": "Workouts" }, { "shot": "workouts" }] }
```

- `seed` (default true): restore the fixture first. `false` starts as a brand-new Rider.
- `start` (default none): a URL hash to open first, e.g. `"#catalogue"` for the component catalogue.
- `{ "click": "Name" }`: press the button or link with that name (the Settings
  section summaries count). `{ "click": { "css": "..." } }` uses a CSS selector.
- `{ "type": { "css": "...", "text": "..." } }`: fill the first matching field with text.
- `{ "shot": "name" }`: save `shots/<name>-<width>.png`.

Exit code is non-zero when a screen logs a console error or a click target is missing.
