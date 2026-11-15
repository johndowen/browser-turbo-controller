# A stateless Vercel backend for Strava upload only

Strava uploads need an OAuth token exchange, and the exchange needs a client secret that cannot live in a browser. So the app gains a small set of Vercel serverless functions that hold the client secret, exchange and refresh tokens, and forward the FIT upload to Strava. The functions keep no state: no database, no accounts, no stored tokens. The Rider's Strava tokens live in their browser only and are never written to a backup, Ride File or export.

This supersedes the "no backend" part of ADR 0002 and the Strava OAuth rejection in ADR 0005. The static-only `app-template-spa` no longer fits this app; the divergence is accepted.

Strava is upload-only: the app never downloads Rides or any other Strava data. Strava's API Policy (cache limit of seven days, no persistent storage, no analytics on Strava Data, no competing with or replicating Strava functionality) makes pulling Strava Data into Fitness, Fatigue and Form risky and probably against the rules. Outdoor Rides come from the Rider's own files and intervals.icu instead (a separate spec). Strava sync is optional and nothing else in the app depends on it.

The Strava client sits behind an interface in core and is tested with a fake. Consequence: hosting now has a server component and a secret to manage, and the real end-to-end check needs the Rider's own Strava developer app.

Amended by [ADR 0013](0013-cloud-database-replica-with-offline-first-riding.md): "no database, no accounts" no longer holds. Rider data now lives in a cloud database, behind server functions that verify the sign-in. Strava remains upload-only. Its tokens are now stored with the Rider's settings in the database, encrypted by the app.
