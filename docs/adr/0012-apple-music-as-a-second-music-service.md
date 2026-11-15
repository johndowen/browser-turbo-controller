# Apple Music as a second Music Service, with a build-time developer token

This amends ADR 0009, which supported Spotify only and rejected Apple Music. A Rider can now connect Apple Music instead of Spotify and get the same Soundtrack: Genre, Energy Tiers, clock-keyed playback, volume, mute and Next song. A Rider has at most one Music Service connected at a time; connecting one disconnects the other. Apple Music plugs into the existing music provider interface in core, so the Ride is unchanged. Music plays inside the browser tab through MusicKit JS and needs an active Apple Music subscription.

ADR 0009 rejected Apple Music because it needs a paid Apple Developer Program membership and a signed developer token, which seemed to pull a backend into every Ride. The token does not need a backend. It is signed once, outside the app, with the owner's MusicKit private key, and is valid for at most six months. It reaches the app at build time as `VITE_APPLE_MUSIC_TOKEN`. The token is visible in the browser by design; the private key never enters the repo, a ticket or an agent. When the token expires, the owner signs a new one and redeploys. Until then music fails like any other music problem: a plain message in PreRide and a Ride without music.

The Rider's own Apple Music sign-in (the music user token) lives in this browser only and never reaches a backup, Ride File or export, as with Spotify. It cannot be refreshed and lasts about six months; when it is rejected, PreRide asks the Rider to connect again, never mid-Ride.

## Music Sources are not written to the Rider's library

Spotify only reads playlists the Rider owns, so the app copies its suggested tracks into sixteen playlists in the Rider's account. Apple Music can read catalog songs and their durations directly, and its API can create library playlists but cannot delete or edit them. So for Apple Music the default Music Source for each Genre and Energy Tier is the app's own list of suggested tracks, resolved once to Apple Music catalog IDs in the UK storefront and shipped with the app. Nothing is written to the Rider's library. A Rider can paste an Apple Music playlist link (a catalog playlist or one of their own) to replace a Music Source, and Reset goes back to the suggested tracks.

Alternatives rejected:

- **A serverless function that signs short-lived developer tokens.** It holds the private key as a Vercel secret and never expires on a schedule, but it would be the app's first server function for a single owner. The six-monthly re-sign is accepted for now.
- **Replacing Spotify with Apple Music.** Spotify already works and stays supported; a Rider picks the service they pay for.
- **Creating sixteen library playlists, as with Spotify.** They could never be removed by the app, and they are not needed to read the tracks.

Consequences: the app owner needs an Apple Developer Program membership, and music on Apple Music stops when the developer token expires until a new one is signed and deployed. Suggested tracks missing from the UK catalog are dropped or replaced by hand. The storefront is fixed to the UK for the shipped IDs; Riders in other storefronts may find some suggested tracks unavailable. The Apple Music facts this rests on (full-track playback in a Chromium tab, reading catalog songs and their durations, reading a pasted playlist's tracks, no API to delete library playlists, the six-month token limits) are from Apple's documentation and not yet checked against a real account; the first human ticket confirms them.

Amended by [ADR 0013](0013-cloud-database-replica-with-offline-first-riding.md): the Apple Music sign-in and chosen Music Sources are now stored with the Rider's settings in the database, so a Rider connects once. The tokens are encrypted by the app and never reach a backup, Ride File or export.
