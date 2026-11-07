# Upload to intervals.icu directly from the browser with an API key

A finished Ride is uploaded by the browser posting its FIT file straight to the intervals.icu API, authenticated with the Rider's athlete ID and API key. There is still no backend. The credentials are stored in the profile in this browser only and are never written to a Ride File, FIT export or Workout export. Strava is reached by the downloaded FIT file (manual upload page) or by intervals.icu forwarding.

Strava OAuth was rejected: the token exchange needs a client secret, which cannot live in a client-only app, so it would need a serverless function. That would reverse ADR 0002's client-only stance (no backend or accounts) for little gain, since intervals.icu already forwards to Strava.

The upload client sits behind a `RideUploader` interface so it is tested with a fake. Consequence: the API key sits in IndexedDB unencrypted, readable by anything running on the app's origin, so the Rider should use a key they can revoke. The exact duplicate response from intervals.icu (assumed HTTP 409/422) and its CORS behaviour are to be confirmed manually against a real account.
