# Spotify-only, in-browser Soundtrack keyed to the Workout clock

During an Indoor Ride the app plays a Soundtrack whose Energy Tier follows the Workout. We support Spotify only in the first version, played inside the browser tab through the Spotify Web Playback SDK. The Rider signs in with the PKCE flow, so no client secret and no backend is needed, and the tokens live in this browser only and never reach a backup, Ride File or export (as with Strava in ADR 0006). The Rider needs Spotify Premium. Music sits behind a provider interface in core, tested with a fake.

The Soundtrack is built when the Rider leaves PreRide and is keyed to the Workout clock, not wall-clock time. Skipping a Step moves the clock, so the rest of the Soundtrack is rebuilt from the new position. Pause stops the music with the clock. Music is always optional: a missing Premium account, an expired token or an outage never blocks or interrupts a Ride.

Alternatives rejected:

- **Apple Music.** It needs a paid developer account and a signed developer token, which would pull the stateless backend of ADR 0006 into every Ride. Possible later behind the provider interface.
- **Amazon Music and YouTube Music.** No usable public playback API for a web app.
- **Controlling another device through Spotify Connect.** More latency and device-selection failure modes than playing in the tab.
- **Querying Spotify by energy.** The audio-features and recommendations endpoints are restricted for new apps (not fully confirmed), so the energy of a track cannot be read. Tracks come from a Music Source per Genre and Energy Tier instead.

Consequences: since February 2026 Spotify Development Mode needs a Premium developer account and caps the number of authorized users, which is acceptable at personal scale but means the app cannot be opened to the public without Spotify's extended-quota review. Whether a playlist's tracks can still be read under those rules is unconfirmed and is the first thing a ticket must check.

## Suggested playlists live in the Rider's account

The app ships suggested tracks for every Genre and Energy Tier. Spotify may refuse to read the tracks of playlists the Rider does not own, so the suggested tracks are added to the Rider's own Spotify as sixteen private playlists (one per Genre and Energy Tier), each recorded as that Genre and tier's Music Source. Creating them needs the playlist permission; sign-ins made before it was requested must sign in again. Setup is safe to repeat: playlists already made are reused and only what is missing is created or filled. A Rider's own pasted playlist replaces the suggested one for a Genre and tier, and Reset goes back to it.

An outage is not a lost sign-in: the stored sign-in is kept and the failure reported. Only a rejected token or refresh token means the Rider signs in again. Storage that is unavailable (private browsing) is tolerated: the sign-in and the chosen playlists then last until reload.

Amended by [ADR 0013](0013-cloud-database-replica-with-offline-first-riding.md): the sign-in and chosen Music Sources are now stored with the Rider's settings in the database, so a Rider connects Spotify once. The tokens are encrypted by the app and never reach a backup, Ride File or export. Playback, the Premium requirement and the Spotify quota limits above are unchanged.
