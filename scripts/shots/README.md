# pnpm shots

`pnpm shots` builds the app (or reuses the build when `SHOTS_REUSE_BUILD` is set), serves it, loads `fixture.json` (its Workouts come through the fake account, its Rides go into the browser's Ride Files), drives headless Chromium through every `scenarios/*.json` and saves
PNGs at 390px and 1280px wide into `shots/` (git-ignored). The clock is fixed at
2026-06-15 so runs are comparable. The simulated Turbo is used; Bluetooth is only simulated in scenarios that ask for it (below).

`pnpm shots workouts calendar` runs only the named scenarios.
`pnpm shots --shard=2/4` runs the second quarter of the (sorted) scenarios; CI runs one per job.

A scenario is a JSON file; add a file to add a scenario, no code change:

```json
{ "seed": true, "steps": [{ "click": "Workouts" }, { "shot": "workouts" }] }
```

- `seed` (default true): load the fixture first. `false` starts as a brand-new Rider.
- `localStorage` (default none): an object of keys to JSON values set before the app loads, e.g. a Spotify sign-in.
- `plans` (default none): planned days the fake account answers; see `scenarios/remove-plan.json`.
- `rides` (default none): more Rides saved in the fake account, each `{ "id", "summary" }` shaped like `fixture.json`'s `savedRide`, listed after the fixture's Ride; see `scenarios/calendar-days.json`.
- `refuseStoragePersistence` (default false): the browser refuses to keep storage, so the storage warning shows.
- `waitingRide` (default false): one finished Ride sits in the upload outbox, so the storage message can show.
- `expectCrash` (default false): the scenario crashes on purpose, so its console and page errors do not fail the run. Any other scenario still fails on them.
- `start` (default none): a URL hash to open first, e.g. `"#catalogue"` for the component catalogue.
- `{ "click": "Name" }`: press the button or link with that name. Settings
  section summaries are not buttons to Playwright: open one with
  `{ "click": { "css": "summary:has(h3:text-is('Privacy'))" } }`. `{ "click": { "css": "..." } }` uses a CSS selector.
- `{ "type": { "css": "...", "text": "..." } }`: fill the first matching field with text.
- `{ "select": { "css": "...", "value": "..." } }`: choose the option with that value in the first matching `<select>`.
- `fakeSpotify` (default false): a Web Playback SDK that always works and a playlist API with long tracks, so a Ride with music can be shown. `"blocked"` makes the player report that the browser blocked audio (iOS Safari).
- `bluetooth` (default none): `"heart-rate-strap"` launches Chromium with Web Bluetooth and a simulated
  strap over the DevTools BluetoothEmulation domain, and picks it in the chooser. The app's real
  Web Bluetooth code runs; the strap sends no heart-rate values (the domain cannot push notifications).
- `{ "shot": "name" }`: save `shots/<name>-<width>.png`.

Exit code is non-zero when a screen logs a console error or a click target is missing.

## Remote scenarios

A scenario can pair a second page as the Remote and capture both pages. No Vercel or outside service
is involved: the runner answers `/api/handshake` from memory, and the two pages connect over WebRTC
on this machine.

- `{ "openRemote": true }`: read the pairing link from the Devices screen (click Pair a Remote first)
  and open it in a second page, in its own browser profile, as the phone.
- `{ "use": "remote" }` / `{ "use": "main" }`: send later `click`, `type` and `shot` steps to the
  Remote page or back to the computer's page. Both pages stay open and connected while you switch.
- `{ "freeze": 12000 }`: block the computer's page for that many milliseconds so the Remote loses the
  connection (it shows Reconnecting after about 6 s). `{ "wait": 8000 }` on the Remote, then shot, then
  `{ "thaw": true }` waits for the computer's page to come back.
- `"start": "remote.html"` with `"seed": false` shows the Remote page not paired.

See `scenarios/remote-ride.json` (No Ride in progress, Paused, Riding with readings, Reconnecting) and
`scenarios/remote-not-paired.json`. Give the Remote a few seconds (`wait`) after a state change.
The layout sweep covers the same states in `e2e/layout-sweep.spec.ts`.

## Scripted fake Bluetooth (`fakeBluetooth`)

`"fakeBluetooth": { "devices": [...] }` installs a fake `navigator.bluetooth` before the page loads
(`fakeBluetooth.mjs`), so the app's real Web Bluetooth glue pairs, connects, subscribes and writes the
Turbo control point against it. Without it the simulated Turbo stays the default. Do not combine it
with `bluetooth`.

Add a device (the chooser offers the first one in range that has the service asked for):

```json
{ "kind": "turbo", "name": "Fake Turbo", "watts": 180, "cadence": 88 }
{ "kind": "heart-rate-strap", "name": "Fake Strap", "bpm": 142 }
{ "kind": "power-meter", "name": "Fake Meter", "watts": 190 }
```

Each connected device sends its reading every 250 ms. Steps that drive it:

- `{ "drop": "Fake Turbo" }`: the link is lost and the device stays out of range, so reconnects fail.
- `{ "restore": "Fake Turbo" }`: the device is back in range; the app's next reconnect attempt succeeds
  (it retries every 2 s).
- `{ "adapter": false }`: the computer's Bluetooth adapter stops responding; `{ "adapter": true }` brings it back.
- `{ "wait": 1500 }`: wait that many milliseconds (readings arrive, the app reconnects).

See `scenarios/fake-ride-drop.json`: pair a Turbo and a strap, start a Ride, drop the Turbo, restore it.
