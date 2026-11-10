# pnpm shots

`pnpm shots` builds the app, serves it, seeds `fixture.json` through the app's own
Settings restore, drives headless Chromium through every `scenarios/*.json` and saves
PNGs at 390px and 1280px wide into `shots/` (git-ignored). The clock is fixed at
2026-06-15 so runs are comparable. The simulated Turbo is used; Bluetooth is only simulated in scenarios that ask for it (below).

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
- `bluetooth` (default none): `"heart-rate-strap"` launches Chromium with Web Bluetooth and a simulated
  strap over the DevTools BluetoothEmulation domain, and picks it in the chooser. The app's real
  Web Bluetooth code runs; the strap sends no heart-rate values (the domain cannot push notifications).
- `{ "shot": "name" }`: save `shots/<name>-<width>.png`.

Exit code is non-zero when a screen logs a console error or a click target is missing.
