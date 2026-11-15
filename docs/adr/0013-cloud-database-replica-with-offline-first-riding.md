# A cloud database holds the Rider's data, and riding stays offline-first

The app is no longer local-only. A Rider signs in and reaches their Workout library, planned Workouts, calendar, profile and preferences, and finished Rides from any browser, so a new browser no longer means starting again. This supersedes the "local-only storage, no backend or accounts" statement in [ADR 0002](0002-chromium-desktop-only-web-bluetooth.md) and the "no database, no accounts" statement in [ADR 0006](0006-stateless-backend-for-strava-upload.md). The local-only model is deprecated.

**Riding never depends on the cloud.** Starting, riding, recording and finishing a Ride need no sign-in, no network and no server. The browser's local store ([ADR 0003](0003-indexeddb-rows-for-ride-file.md)) remains the place a Ride is written, and the cloud database is a replica that is brought up to date afterwards and retries on its own. A Rider who is signed out, offline, or whose session cannot be verified can still do everything they could before. Sync is never a reason to block, delay or lose a Ride.

**Sign-in is Clerk.** Clerk provides identity only: a verified user id and the sign-in methods. It does not hold the Rider's data, including settings. The app loads Clerk only after it has started, so it never waits on Clerk to ride. Auth sits behind a small interface in the app and in the server functions, as the Strava and music providers do, so another provider could replace Clerk in a contained change. Better Auth was considered and rejected for now: Clerk takes on session security, email delivery and abuse protection for an app with one developer, at the price of one more third party holding Rider emails.

**What is stored in the cloud database:** finished Rides, the Workout library, planned Workouts and the calendar, and the Rider's profile and preferences. Performance charts are not stored; they are derived from Rides on each device. Every query is scoped to the verified user id, so a Rider can reach only their own data.

**Settings are stored once, in the database, including connections.** A Rider sets things up once and finds them on every browser. That includes the connections to Spotify, Strava and intervals.icu (their sign-ins and tokens) and the Music Sources chosen per Genre and Energy Tier, not only the profile and preferences. This reverses the promise in ADR 0006 and [ADR 0009](0009-spotify-only-in-browser-soundtrack-keyed-to-workout-clock.md) that these stay in the browser. Because a token is a credential, it is stored encrypted by the app itself, not only by the provider's encryption at rest, and is never returned to a browser other than the signed-in Rider's own. Riding still never depends on it: a connection that cannot be loaded or has expired never blocks or interrupts a Ride, as before. What stays in the browser is only what means nothing elsewhere: the remembered paired devices of [ADR 0010](0010-remember-paired-devices-and-connect-automatically.md). The existing export stays as the way to take data out, and it must still leave tokens out.

**Health data is encrypted in transit and at rest** on the server. The server's functions are the only way to the database; the browser never talks to it directly.

**Consequences:** hosting now holds Rider data, so the project takes on privacy duties (what is stored, for how long, and how a Rider deletes their account and data) and a database and secrets to manage. The static-only `app-template-spa` no longer describes this app, a divergence already accepted in ADR 0006.

## Not decided yet

These are being settled in the grilling on #266 and are recorded here as open, not as decisions:

- The database and host (Postgres on Vercel is the proposal).
- Sign-in methods, and how connection tokens are encrypted by the app (who holds the key) and whether Strava's API policy allows storing its tokens server-side.
- The sync model: outbox, retries, order, conflicts and deletes.
- What happens on a first sign-in on a browser that already holds local data, and what changes for existing Riders.
- Scale, privacy statements and account deletion, and the order the work is sliced.

The ADR is updated, or a later ADR supersedes it, when those are settled.
