# Upload to intervals.icu directly from the browser with an API key

A finished Ride is uploaded by the browser posting its FIT file straight to the intervals.icu API, authenticated with the Rider's athlete ID and API key. There is still no backend. The credentials are stored in the profile in this browser only and are never written to a Ride File, FIT export or Workout export.

The upload client sits behind a `RideUploader` interface so it is tested with a fake. Consequence: the API key sits in IndexedDB unencrypted, readable by anything running on the app's origin, so the Rider should use a key they can revoke. The exact duplicate response from intervals.icu (assumed HTTP 409/422) and its CORS behaviour are to be confirmed manually against a real account.
