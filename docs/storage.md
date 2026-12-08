# What the app keeps, and where

The app keeps Rider data in three places: `localStorage` (small key-value, wiped by private mode, a kiosk profile or "clear site data"), IndexedDB (larger, survives more, but the browser may still evict it unless persistent storage is granted), and the server (only for a signed-in Rider). `sessionStorage` is not written anywhere.

`scripts/checks/storageRules.mjs` fails `pnpm check:repo` when the code writes a key or store that is not named in backticks in this file.

At the first launch the app asks the browser for persistent storage. When the browser refuses, or is in private mode, the Rider is told once in plain words (`packages/web/src/storageWarning.ts`). The warning remembers it was shown under `turbo.storageWarningShown`.

## IndexedDB

Database `browser-turbo-controller`.

| Store or key                  | Holds                                                       | If lost                              | On the server                                                      |
| ----------------------------- | ----------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------ |
| `browser-turbo-controller`    | The database itself                                         | Everything below                     | Partly                                                             |
| `rideLines` (index `byRide`)  | The Ride File lines of every Ride                           | Rides are gone                       | Signed-in Riders: synced Rides only; a Ride not yet synced is lost |
| `workouts`                    | Saved Workouts                                              | Workouts gone                        | Yes, synced when signed in                                         |
| `plans`                       | Planned Workouts by date                                    | Plans gone                           | Yes, synced when signed in                                         |
| `profile` (record `rider`)    | The Rider's settings (weight, threshold, Fitness and so on) | Rider must set up again              | Yes, synced when signed in                                         |
| `rides.position` (outbox key) | The sync position: which changes this device already has    | Next sync receives the full set once | No                                                                 |
| `rides.uploads` (outbox key)  | Finished Rides still waiting to reach the account           | Next sync finds and re-uploads them  | No                                                                 |
| `rides.uploaded` (outbox key) | How many lines of each Ride the account already has         | Next sync re-checks each Ride        | No                                                                 |

Database `browser-turbo-controller-answers`:

| Store or key           | Holds                                                                           | If lost                        | On the server     |
| ---------------------- | ------------------------------------------------------------------------------- | ------------------------------ | ----------------- |
| `answers` (key `last`) | The account's last answers (Calendar, Fitness), copied read-only with their age | Screens wait for the next read | Yes, it is a copy |

## localStorage

| Key                              | Holds                                                                           | If lost                                                    | On the server                                 |
| -------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------- |
| `rideListCache.v1`               | Summaries of every Ride, so the lists open without reading Ride Files           | The next list reads each Ride File once again              | No                                            |
| `rideHeldIds.v1`                 | Ids of the Rides the Rides module holds, so the lists need not load their lines | The next list loads the Rides module once to rebuild it    | No                                            |
| `turbo.deletedRides`             | Ids of Rides the Rider deleted                                                  | **Deleted Rides come back after the next sync**            | No                                            |
| `settings-sync`                  | Sync state for settings (what was last sent)                                    | Next sync re-sends; a conflict may pick the server's value | No                                            |
| `workout-sync`                   | Sync state for Workouts                                                         | Deleted Workouts may come back                             | No                                            |
| `plan-sync`                      | Sync state for Planned Workouts                                                 | Deleted plans may come back                                | No                                            |
| `spotify-sign-in`                | Spotify sign-in tokens                                                          | Rider signs in to Spotify again                            | Synced as a connection setting when signed in |
| `spotify-music-sources`          | Chosen playlists per genre and tier                                             | Rider picks again                                          | Yes (settings sync)                           |
| `music-genre`                    | Chosen genre, or off                                                            | Rider picks again                                          | Yes (settings sync)                           |
| `apple-music-sign-in`            | Apple Music user token                                                          | Rider signs in again                                       | Synced as a connection setting when signed in |
| `apple-music-sources`            | Chosen Apple Music playlists                                                    | Rider picks again                                          | Yes (settings sync)                           |
| `known-devices`                  | Bluetooth devices seen before                                                   | Rider pairs again                                          | No                                            |
| `remote-pairing`                 | Pairing host details for the Remote                                             | Pair again                                                 | No                                            |
| `remote-pairing-confirmed`       | That the pairing was confirmed                                                  | Confirm again                                              | No                                            |
| `remote-paired-host`             | The paired host on the Remote                                                   | Pair again                                                 | No                                            |
| `turbo-theme`                    | Light or dark choice                                                            | Back to default                                            | No                                            |
| `turbo-energy-unit`              | kJ or calories                                                                  | Back to default                                            | No                                            |
| `turbo-distance-view`            | Speed or Distance on the Ride screen                                            | Back to default                                            | No                                            |
| `turbo-step-countdown`           | Step countdown on or off                                                        | Back to default                                            | No                                            |
| `turbo-timer-size`               | Timer size                                                                      | Back to default                                            | No                                            |
| `turbo-coach`                    | Coach settings                                                                  | Back to default                                            | No                                            |
| `turbo-coach-log`                | Recent Coach messages                                                           | Log empties                                                | No                                            |
| `turbo-ride-controls-dock`       | Ride controls at top or bottom                                                  | Back to default                                            | No                                            |
| `turbo-ride-music-dock-position` | Where the Ride music dock sits                                                  | Back to default                                            | No                                            |
| `sidebar-collapsed`              | Whether the sidebar is collapsed                                                | Back to default                                            | No                                            |
| `turbo.crashReports`             | Whether crash reports are off                                                   | Reports go back on                                         | No                                            |
| `turbo.storageWarningShown`      | That the storage warning was shown                                              | Warning shows again                                        | No                                            |
| `bluetooth-log`                  | Bluetooth trail, development builds only                                        | Nothing                                                    | No                                            |
| `fake-auth`                      | Fake sign-in, tests and development only                                        | Nothing                                                    | No                                            |

## sessionStorage

Nothing is written.

## Decisions for the owner

Data a Rider would lose, or see come back wrongly, if the browser wiped `localStorage`, with a proposed home:

1. `turbo.deletedRides`: deleted Rides come back. Proposed: IndexedDB beside `rideLines` (a tombstone per Ride), and the server for a signed-in Rider.
2. `workout-sync` and `plan-sync`: lost sync state brings back deleted Workouts and plans. Proposed: IndexedDB beside `workouts` and `plans`.
3. `settings-sync`: lost state can overwrite a newer value. Proposed: IndexedDB beside `profile`.
4. Connection tokens and music sources (`spotify-sign-in`, `apple-music-sign-in` and the sources): a nuisance only; leave, or let the server hold them.

Nothing is moved by this review.
