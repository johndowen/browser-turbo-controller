# What the app keeps, and where

The app keeps Rider data in three places: `localStorage` (small key-value, wiped by private mode, a kiosk profile or "clear site data"), IndexedDB (larger, survives more, but the browser may still evict it unless persistent storage is granted), and the server (only for a signed-in Rider). `sessionStorage` is not written anywhere.

`scripts/checks/storageRules.mjs` fails `pnpm check:repo` when the code writes a key or store that is not named in backticks in this file.

At the first launch the app asks the browser for persistent storage. When the browser refuses, or is in private mode, the Rider is told once in plain words (`packages/web/src/storageWarning.ts`). The warning remembers it was shown under `turbo.storageWarningShown`.

## IndexedDB

Database `browser-turbo-controller`. When the app is opened for one account's area, the database is `browser-turbo-controller@<account id>` instead, and holds only that account's data.

| Store or key                      | Holds                                                                                                                                                                                                                         | If lost                                                                                     | On the server                                                                          |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `browser-turbo-controller`        | The database itself                                                                                                                                                                                                           | Everything below                                                                            | Partly                                                                                 |
| `rideLines` (index `byRide`)      | The Ride File lines of every Ride                                                                                                                                                                                             | Rides are gone                                                                              | Signed-in Riders: synced Rides only; a Ride not yet synced is lost                     |
| `workouts`                        | Saved Workouts                                                                                                                                                                                                                | Workouts gone                                                                               | Yes, synced when signed in                                                             |
| `plans`                           | Planned Workouts by date                                                                                                                                                                                                      | Plans gone                                                                                  | Yes, synced when signed in                                                             |
| `profile` (record `rider`)        | This device's own choices (appearance, builder mode, welcome, intervals.icu, uploaded Rides) and the profile values saved before they lived in the account, which only the takeover and the one-time copy to the account read | Choices return to their defaults; old profile values not yet copied to the account are lost | On the server only intervals.icu is kept from it; the profile values are the account's |
| `rides.position` (outbox key)     | The sync position: which changes this device already has                                                                                                                                                                      | Next sync receives the full set once                                                        | No                                                                                     |
| `rides.sendQueue` (outbox key)    | Finished Rides not yet saved to the account                                                                                                                                                                                   | They are never sent                                                                         | No                                                                                     |
| `rides.refused` (outbox key)      | Rides the server refused, with the reason and line count                                                                                                                                                                      | The Ride shows Waiting to upload again                                                      | No                                                                                     |
| `rides.tombstones` (outbox key)   | Ids of Rides the Rider deleted, here or on another device                                                                                                                                                                     | Next sync reads the account's deletions again from the start                                | No                                                                                     |
| `rides.feedPosition` (outbox key) | How far the account's Ride changes feed has been read                                                                                                                                                                         | Next sync asks from the start                                                               | No                                                                                     |

Database `browser-turbo-controller-answers`:

| Store or key           | Holds                                                                                          | If lost                        | On the server     |
| ---------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------ | ----------------- |
| `answers` (key `last`) | The account's last answers (Calendar, Fitness, AI tools list), copied read-only with their age | Screens wait for the next read | Yes, it is a copy |

Database `browser-turbo-controller-answers@<area>`: the same store and key, one database per account area. The app uses it once the area is switched on.
Database `browser-turbo-controller-device-store`: the device store, holding saved records by kind, the outbox entries and the confirmed snapshots. For one account's area it is `browser-turbo-controller-device-store@<account id>`.

## localStorage

| Key                         | Holds                                                                          | If lost                                 | On the server                                 |
| --------------------------- | ------------------------------------------------------------------------------ | --------------------------------------- | --------------------------------------------- |
| `spotify-sign-in`           | Spotify sign-in tokens                                                         | Rider signs in to Spotify again         | Synced as a connection setting when signed in |
| `spotify-music-sources`     | Chosen playlists per genre and tier                                            | Rider picks again                       | Yes (account Settings read)                   |
| `music-genre`               | Chosen genre, or off                                                           | Rider picks again                       | No                                            |
| `apple-music-sign-in`       | Apple Music user token                                                         | Rider signs in again                    | Synced as a connection setting when signed in |
| `apple-music-sources`       | Chosen Apple Music playlists                                                   | Rider picks again                       | Yes (account Settings read)                   |
| `browser-owner`             | The first Rider to sign in, who owns the stores without an id in their name    | The next Rider to sign in becomes owner | No                                            |
| `known-devices`             | Bluetooth devices seen before                                                  | Rider pairs again                       | No                                            |
| `remote-pairing`            | Pairing host details for the Remote                                            | Pair again                              | No                                            |
| `remote-pairing-confirmed`  | That the pairing was confirmed                                                 | Confirm again                           | No                                            |
| `remote-paired-host`        | The paired host on the Remote                                                  | Pair again                              | No                                            |
| `turbo-theme`               | Light or dark choice                                                           | Back to default                         | No                                            |
| `turbo-energy-unit`         | kJ or calories                                                                 | Back to default                         | No                                            |
| `turbo-distance-view`       | Speed or Distance on the Ride screen                                           | Back to default                         | No                                            |
| `turbo-step-countdown`      | Step countdown on or off                                                       | Back to default                         | No                                            |
| `turbo-timer-size`          | Old Timer size, removed at start-up                                            | Gone after the first start              | No                                            |
| `turbo-text-size`           | Text size (Standard, Large, Largest)                                           | Back to default                         | No                                            |
| `turbo-coach`               | Coach settings                                                                 | Back to default                         | No                                            |
| `turbo-coach-log`           | Recent Coach messages                                                          | Log empties                             | No                                            |
| `turbo-ride-controls-dock`  | Ride controls at top or bottom                                                 | Back to default                         | No                                            |
| `sidebar-collapsed`         | Whether the sidebar is collapsed                                               | Back to default                         | No                                            |
| `turbo.crashReports`        | Whether crash reports are off                                                  | Reports go back on                      | No                                            |
| `turbo.storageWarningShown` | That the storage warning was shown                                             | Warning shows again                     | No                                            |
| `turbo.authReload`          | That the sign-in code already caused one reload; cleared once it loads         | One more reload may happen              | No                                            |
| `turbo.fillRideIds`         | The Ride ids the account held when the last fill of stored results finished    | The fill runs once more                 | No                                            |
| `turbo.deviceRecordsCopied` | That this device's Workouts and plans were copied to the account               | The copy runs once more                 | No                                            |
| `bluetooth-log`             | Bluetooth trail, development builds only                                       | Nothing                                 | No                                            |
| `fake-auth`                 | Fake sign-in, tests and development only                                       | Nothing                                 | No                                            |
| `account-id`                | Id of the last signed-in account                                               | Nothing                                 | No                                            |
| `session-expiry`            | When the signed-in session ends, to sign in offline                            | Nothing                                 | No                                            |
| `turbo.takeover`            | Which account took over the data from before accounts, and whether it finished | The next sign-in may take over again    | No                                            |
| `turbo.ftpGoal`             | The FTP goal and its weekly outline                                            | Goal is gone; Rider sets it again       | No                                            |
| `turbo.profileCopied`       | That this device's profile was copied to the account                           | The copy runs once more                 | No                                            |

## sessionStorage

Nothing is written.

## Decisions for the owner

Data a Rider would lose, or see come back wrongly, if the browser wiped `localStorage`, with a proposed home:

1. `settings-sync`: lost state can overwrite a newer value. Proposed: IndexedDB beside `profile`.
2. Connection tokens and music sources (`spotify-sign-in`, `apple-music-sign-in` and the sources): a nuisance only; leave, or let the server hold them.

Nothing is moved by this review.

The kept power bests of every Ride sit in the device store under the records kind `rides.bests` (derived data, never part of a Ride File; if lost, Fitness works them out again from the Rides; not on the server).
