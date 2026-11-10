# Spotify-only, in-browser Soundtrack keyed to the Workout clock

During an Indoor Ride the app plays a Soundtrack whose Energy Tier follows the Workout. We support Spotify only in the first version, played inside the browser tab through the Spotify Web Playback SDK. The Rider signs in with the PKCE flow, so no client secret and no backend is needed, and the tokens live in this browser only and never reach a backup, Ride File or export (as with Strava in ADR 0006). The Rider needs Spotify Premium. Music sits behind a provider interface in core, tested with a fake.

The Soundtrack is built when the Rider leaves PreRide and is keyed to the Workout clock, not wall-clock time. Skipping a Step moves the clock, so the rest of the Soundtrack is rebuilt from the new position. Pause stops the music with the clock. Music is always optional: a missing Premium account, an expired token or an outage never blocks or interrupts a Ride.

Alternatives rejected:

- **Apple Music.** It needs a paid developer account and a signed developer token, which would pull the stateless backend of ADR 0006 into every Ride. Possible later behind the provider interface.
- **Amazon Music and YouTube Music.** No usable public playback API for a web app.
- **Controlling another device through Spotify Connect.** More latency and device-selection failure modes than playing in the tab.
- **Querying Spotify by energy.** The audio-features and recommendations endpoints are restricted for new apps (not fully confirmed), so the energy of a track cannot be read. Tracks come from a Music Source per Genre and Energy Tier instead.

Consequences: since February 2026 Spotify Development Mode needs a Premium developer account and caps the number of authorized users, which is acceptable at personal scale but means the app cannot be opened to the public without Spotify's extended-quota review. Whether a playlist's tracks can still be read under those rules is unconfirmed and is the first thing a ticket must check.
