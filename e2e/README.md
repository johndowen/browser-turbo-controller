# Browser coverage and Vitest audit

`pnpm test:e2e` builds the production app, starts its own preview server on
127.0.0.1:4174, and runs Playwright Test in Chromium. The layout specs (`layout-sweep.spec.ts` and
every `*-layout.spec.ts`) run at two widths: 390×800 (phone) and 1280×720
(desktop). Every other spec runs once, on desktop. Widths between the two are not
tested: the band of roughly 800 to 900 px, where cards switch layout, is untested.
An occupied port fails rather than silently testing a stale server.
Chromium matches the supported browser family; the phone project tests a narrow
viewport, not Android hardware.

```sh
pnpm exec playwright install chromium       # once; --with-deps on Linux CI
pnpm test:e2e                              # layout specs at two viewports, the rest once
pnpm test:e2e --project=desktop             # one project
pnpm test:e2e e2e/ride.spec.ts              # simulated Turbo and virtual time
pnpm test:e2e e2e/bluetooth.spec.ts         # scripted browser Bluetooth fake
pnpm typecheck:e2e                         # test/config TypeScript
pnpm exec playwright show-report           # last HTML report
```

Every test gets fresh browser storage and completes onboarding through the UI.
Library and Ride persistence use real IndexedDB and are checked after reloads.
Locators prefer roles and names, using CSS only for structures without unique
accessible names. Assertions await observable outcomes; there are no real-time
sleep calls or app-state injection. CI keeps failure traces, screenshots and
the HTML report. `pnpm test` and `pnpm test:coverage` remain Vitest-only;
`pnpm typecheck` also checks the E2E files.

## Turbo hardware and time

`ride.spec.ts` installs Playwright's clock **before navigation**, lets setup
load, and pauses time before starting a Ride. It chooses **Use simulated
Turbo** and **Start pedalling** with the app's existing controls. A 250 ms
virtual tick detects pedalling; `page.clock.fastForward("20:00")` then advances
the production timestamp-driven simulation without waiting twenty minutes.

The hour Workout has 20 minutes at 60% FTP, 30 at 90%, and 10 at 50%, with FTP
200 W. At 20, 50 and 60 minutes the test checks elapsed/remaining time, current
Lap and table marker, target watts, sampled power, average power at the end,
Cool-down, Finish disabling controls, and the kept Ride in Calendar's List view
after reload. At a Step boundary sampled power describes the second just
ridden; the target describes the next Step. Another test advances ten virtual
minutes while Paused and ten while the Turbo is disconnected, checking that
neither consumes Workout time, then reconnects and resumes.

`fastForward` fires due timers once and exercises late-tick catch-up. It uses
the latest simulated sensor reading for caught-up samples, not a physiological
heart-rate model or second-by-second Ramp response. Use `page.clock.runFor(ms)`
for short scenarios needing every timer tick. Keep exhaustive sample, Ramp and
timestamp arithmetic in Vitest. No test-only clock API was added to the app.

`bluetooth.spec.ts` reuses `scripts/shots/fakeBluetooth.mjs` at the hardware
boundary. The app's production chooser, GATT connection, FTMS control-point
and notification adapters run in Chromium. The fake Turbo/strap publish power,
cadence and heart rate; dropping the fake Turbo pauses the Ride and ten virtual
minutes do not consume Workout time. This proves browser integration against a
scripted fake, not the OS chooser, radio transport or physical Turbo behaviour.

## Selection and retained tests

Coverage is additive: all **76 Vitest files / 1,116 cases** on the current base
remain. Browser journeys strengthen UI-facing claims without lowering floors
or translating pure cases into clicks. E2E runs are reported separately from
Vitest's V8 percentages.

| Vitest files in `packages/web/src`                                                                                                                                     | Browser equivalents / selection                                                                                                                                                                                | Why keep the Vitest coverage                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `menu.test.ts`, `bottomMenu.test.tsx`, `focusRing.test.ts`                                                                                                             | All five screens, Tab/Shift+Tab, Enter/Space, current-page marker, computed focus ring                                                                                                                         | Pure menu predicates and shared CSS/token constraints are distinct from rendered interactions.                                                                                                                                             |
| `settingsLayout.test.tsx`, `welcomeScreen.test.tsx`                                                                                                                    | Welcome popup, focus trap, four-step setup and saved Profile after reload, unfinished setup cancellation, Settings disclosures                                                                                 | Static markup and pure trapTab edge cases (including no controls) stay fast and precise.                                                                                                                                                   |
| `workoutsToolbar.test.ts`, `builderMode.test.ts`, `visualBlocksLayout.test.ts`, `workoutEditorText.test.tsx`, `startPoint.test.tsx`                                    | Blank start, calm empty Text editor, invalid-save/name gates, saved actions and Tab order, FTP link, mode persistence, shared edits, Undo/Redo, error-line repair, named Step/Ramp/Repeat actions              | Source-wide flex/order rules, every gallery option, clamped offsets and unit conversion arithmetic remain independent contracts.                                                                                                           |
| `workoutsScreen.test.tsx`                                                                                                                                              | Source Mine, name search/no match/reset, read-only Starter detail, saved editable copy, persisted own Workouts                                                                                                 | Exhaustive combined Zone/Duration/Source/search permutations and computed summaries belong in the unit suite.                                                                                                                              |
| `preRide.test.ts`, `preRideSummary.test.tsx`, `rideLayout.test.tsx`, `devices.test.tsx`, `webBluetooth.test.ts`                                                        | Disabled Start with reason, simulated Turbo enabling it, real browser adapter pairing against fake hardware, sensor readouts/drop, Simulator, Intensity limits/targets, hour-long virtual Ride, Finish/history | Port branches, protocol bytes, chooser/GATT failures/retries, Bluetooth log contents, exhaustive rendered states and CSS formulas are more precise at their existing seam. Physical Bluetooth is outside this suite.                       |
| `planning.test.ts`, `planningScreen.test.tsx`, `calendarToggle.test.tsx`, `calendarGuide.test.tsx`, `trainingCalendarScreen.test.tsx`, `fitnessCalendarAgree.test.tsx` | Plan saved Workout from detail, move/remove it and verify persistence, Calendar Weeks/List and kept Ride                                                                                                       | Pure plan replacement/cancellation, dates, projected/achieved percentages, weekly calculations and Calendar/Fitness agreement retain their deterministic fixtures.                                                                         |
| `scrollToTop.test.ts`, `layoutCheck.test.ts`                                                                                                                           | Real screen scroll reset, final Settings control above menu, narrow-page overflow checks                                                                                                                       | Scroll-port contract, deliberate overlap/overflow failures and the model's own assertions are unit cases. E2E samples specific pages/controls rather than claiming a full geometry audit.                                                  |
| `uiChecks.test.ts`                                                                                                                                                     | Persisted theme, System media changes, fixed override, resolved root/meta colours, reduced-motion computed styles                                                                                              | Watcher teardown, exhaustive Zone contrast, global CSS override and unused-selector rules need direct/static checks.                                                                                                                       |
| `tokens.test.ts`, `tokenSweep.test.ts`, `paletteSource.test.ts`, `noInlineStyle.test.ts`                                                                               | Retain as static checks                                                                                                                                                                                        | A rendered sample cannot prove source-wide token ownership, no inline style, unused tokens or every numerical contrast pair.                                                                                                               |
| `identity.test.ts`, `serviceWorker.test.ts`                                                                                                                            | Existing `pnpm verify:pwa` remains the real installability/offline check                                                                                                                                       | PNG dimensions, source/manifest identity, deterministic cache generation/ownership and no takeover remain artifact/generator contracts. E2E contexts block service workers for isolation.                                                  |
| `knownDevices.test.ts`, `recoveredRide.test.ts`, `confirm.test.ts`, `dial.test.ts`                                                                                     | Normal confirm cancellation/focus and hardware connection are exercised in journeys                                                                                                                            | Malformed/legacy storage shapes, recovery adoption/status, hostless prompt fallback and dial geometry/contrast are direct function/contract tests.                                                                                         |
| `screenHints.test.tsx`, `helpScreen.test.tsx`, `resumeBanner.test.tsx`, `catalogue.test.tsx`                                                                           | Retained component/static coverage                                                                                                                                                                             | Exact copy, all hint persistence branches, catalogue/source constraints and recovery banner states are not blindly translated into another set of markup assertions. Broader help/recovery journeys are future coverage, not claimed here. |
| All 37 core test files                                                                                                                                                 | Setup, Library, planning and Ride journeys cover UI integration                                                                                                                                                | The core is deliberately DOM-free: parser/model permutations, FIT codecs, numeric calculations, store errors, recovery/event folding, device/search contracts, timestamps and HTTP adapters belong in deterministic unit tests.            |

The browser overflow check exposed a Visual Step action row whose `flex: 0 0
auto` prevented it from shrinking on phones. The small CSS fix lets its existing
wrapping layout fit the block, guarded by the browser regression.

The existing PWA check runs separately on port 4173. CI's Browser check runs both
suites. The screenshot/scenario runner (`pnpm shots`) remains available for
visual inspection and richer manual Bluetooth scenarios; these E2E tests add
assertions and a standard test runner rather than replacing it.

The layout sweep tests tagged `@webkit` also run in WebKit at phone width (the `webkit-phone` project).
