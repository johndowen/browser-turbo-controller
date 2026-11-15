# A cloud database holds the Rider's data, and riding stays offline-first

The app is no longer local-only. A Rider signs in and reaches their Workout library, planned Workouts, calendar, profile and preferences, and finished Rides from any browser, so a new browser no longer means starting again. This supersedes the "local-only storage, no backend or accounts" statement in [ADR 0002](0002-chromium-desktop-only-web-bluetooth.md). The local-only model is deprecated.

**Riding never depends on the cloud.** Starting, riding, recording and finishing a Ride need no sign-in, no network and no server. The browser's local store ([ADR 0003](0003-indexeddb-rows-for-ride-file.md)) remains the place a Ride is written, and the cloud database is a replica that is brought up to date afterwards and retries on its own. A Rider who is signed out, offline, or whose session cannot be verified can still do everything they could before. Sync is never a reason to block, delay or lose a Ride.

**Sign-in is Clerk.** Clerk provides identity only: a verified user id and the sign-in methods. It does not hold the Rider's data, including settings. The app loads Clerk only after it has started, so it never waits on Clerk to ride. Auth sits behind a small interface in the app and in the server functions, as the music providers do, so another provider could replace Clerk in a contained change. Better Auth was considered and rejected for now: Clerk takes on session security, email delivery and abuse protection for an app with one developer, at the price of one more third party holding Rider emails.

**What is stored in the cloud database:** finished Rides, the Workout library, planned Workouts and the calendar, and the Rider's profile and preferences. Performance charts are not stored; they are derived from Rides on each device. Every query is scoped to the verified user id, so a Rider can reach only their own data.

**Settings are stored once, in the database, including connections.** A Rider sets things up once and finds them on every browser. That includes the connections to Spotify and intervals.icu (their sign-ins and tokens) and the Music Sources chosen per Genre and Energy Tier, not only the profile and preferences. This reverses the promise in [ADR 0009](0009-spotify-only-in-browser-soundtrack-keyed-to-workout-clock.md) that these stay in the browser. Because a token is a credential, it is stored encrypted by the app itself, not only by the provider's encryption at rest, and is never returned to a browser other than the signed-in Rider's own. Riding still never depends on it: a connection that cannot be loaded or has expired never blocks or interrupts a Ride, as before. What stays in the browser is only what means nothing elsewhere: the remembered paired devices of [ADR 0010](0010-remember-paired-devices-and-connect-automatically.md). The existing export stays as the way to take data out, and it must still leave tokens out.

**Health data is encrypted in transit and at rest** on the server. The server's functions are the only way to the database; the browser never talks to it directly.

**Consequences:** hosting now holds Rider data, so the project takes on privacy duties (what is stored, for how long, and how a Rider deletes their account and data) and a database and secrets to manage. The static-only `app-template-spa` no longer describes this app, a divergence accepted here.

## Facts confirmed in research

Checked in [the findings note](../findings/accounts-design-facts.md) (#353). Two refinements:

- **Tokens are deleted at once, never marked.** Spotify's terms require deleting a Rider's data within five days of disconnecting, so a disconnect and an account deletion remove stored tokens immediately. The 30-day delete marker applies only to records that sync between browsers, not to tokens.
- **The token-encryption key is versioned.** Each stored token carries the version of the key that encrypted it, so a key can be rotated by adding a new version, re-encrypting, then retiring the old one. Replacing a single key value would lose every stored token.

Unresolved, to be settled before any Rider besides the Owner is invited: Clerk's offline session refresh (proved by browser test in slice 1), whether Apple's terms restrict keeping the Music User Token on a server, and Vercel Hobby's terms for this use.

## Not decided yet

These are being settled in the grilling on #266 and are recorded here as open, not as decisions:

- The database and host (Postgres on Vercel is the proposal).
- Sign-in methods, and how connection tokens are encrypted by the app (who holds the key).
- The sync model: outbox, retries, order, conflicts and deletes.
- What happens on a first sign-in on a browser that already holds local data, and what changes for existing Riders.
- Scale, privacy statements and account deletion, and the order the work is sliced.

The ADR is updated, or a later ADR supersedes it, when those are settled.

## Finished Rides (#359)

A finished Ride is uploaded once. The function writes the compressed Ride File to Vercel Blob at a path made from the Rider and the Ride id, then inserts one row with `on conflict do nothing`, so a retry rewrites the same file and never adds a second row, and a row never points at a missing file. A Ride is immutable, so there is no merge: the browser uploads local Rides the account lacks and downloads account Rides it lacks, which is also the first sign-in merge. A daily cron removes files with no row once they are an hour old. Outdoor Rides can be edited after the fact and are not synced by this slice.

## Account deletion (ticket #360)

`DELETE /api/account` removes the Rider's Ride Files, then every row in every table, then the Clerk account, in that order. A failure part-way leaves the sign-in working so the Rider can ask again; once the account is gone the token no longer verifies, so a second request finds nothing. Local data on the device is never touched. Settings carries the privacy statement (`PrivacyStatement.tsx`); the delete action is on the Account screen behind a confirmation dialog.
