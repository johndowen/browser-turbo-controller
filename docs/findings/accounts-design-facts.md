# Findings: facts behind the accounts design (#353, spec #352)

All web pages were read on 2026-11-15. The fetch tool summarises a page, so quotes below are the tool's extracts; re-read the cited page before building on a figure that matters. "Unresolved" means the sources read did not settle it.

## 1. Clerk

| Question                                                    | Answer                                                                                                                                                                                                                                                                                                                                                             | Source                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| Free-plan limits                                            | 50,000 Monthly Retained Users per app; 3 dashboard seats; up to 3 social providers; email codes included; "Fixed, 7 day session lifetime"; 1 day of application logs; community support. Tens of Riders is far inside this.                                                                                                                                        | https://clerk.com/pricing                                 |
| Can the app start offline?                                  | The app does not need to: the design loads Clerk after the app has started, so a missing script cannot block riding. Clerk's own SDK can "bootstrap offline using cached Clerk resources" and "gracefully falls back to cached resources" after one failed fetch, but that feature is `__experimental_resourceCache` and "subject to change". Do not depend on it. | https://clerk.com/docs/guides/development/offline-support |
| Session refresh offline, expired session, Clerk unreachable | **Unresolved.** The pages read do not state the session token lifetime, refresh interval, or what `getToken()` does when refresh fails. They say only that the token is "short-lived", set by the "Token lifetime JWT template setting", and kept in a cookie.                                                                                                     | https://clerk.com/docs/guides/sessions/session-tokens     |

Consequence: nothing in the design needs Clerk to ride, so this is not a contradiction. Slice 1 must prove it by browser test (offline, expired session, Clerk script blocked) rather than rely on Clerk's documentation. The sync layer must treat "no valid token" as "stay signed out for now, keep the outbox", never as an error that reaches a Ride.

## 2. Neon, Vercel Blob and the real Ride File size

Limits:

| Service             | Free-plan limit                                                                                                                                                                                                                                                                                      | Source                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Neon                | Storage 1 GB per project (writes blocked above, nothing deleted); 100 CU-hours per project; 5 GB egress per project. Reaching compute or egress limits suspends compute until the next billing period.                                                                                               | https://neon.com/pricing                                                        |
| Vercel Blob (Hobby) | Storage 1 GB; first 10,000 simple operations; first 2,000 advanced operations (uploads count); first 10 GB data transfer. "You will not be able to access Vercel Blob if limits are exceeded", for 30 days. Delete operations are free. Rate limits 20 simple and 15 advanced operations per second. | https://vercel.com/docs/vercel-blob/usage-and-pricing (last updated 2026-09-23) |

Measured size. I recorded a one-hour Ride through the real `Ride` class (`packages/core`, simulated Turbo and strap, one sample per second, 3,601 lines) and gzipped the JSONL (`node:zlib`, default level). This was a throwaway measurement; the script is not kept.

| Case                                                                                                                                                                                                  | Raw    | Gzip  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ----- |
| Simulated values (smooth, the best case)                                                                                                                                                              | 502 KB | 28 KB |
| Same Ride with every numeric field randomly varied by up to 15% (pessimistic: real power, heart rate and cadence are integers and vary less, but I also varied the decimal speed and distance fields) | 518 KB | 69 KB |

So a one-hour Ride is roughly 30 to 70 KB compressed, and a three-hour Ride three times that. The spec's 100 to 200 KB is a safe upper estimate for an ordinary Ride, not an under-estimate. Not measured: a Ride with Soundtrack events and many pauses, and a real recorded Ride from a physical Turbo (unresolved; a Rider with real hardware can check one from a Ride File export).

Against the volume of about ten Riders each finishing about 200 Rides a year (2,000 Rides a year):

- Blob storage: 2,000 x 200 KB = 400 MB a year at the upper estimate (about 140 MB at 70 KB). The 1 GB limit lasts about 2.5 years at the upper estimate, and longer in practice.
- Blob advanced operations: 2,000 uploads a year is under 170 a month against 2,000 included. Orphan cleanup deletes are free.
- Blob transfer: a Rider opens a Ride File rarely; 10 GB is not a constraint.
- Neon: a Ride row is tens of bytes of metadata, so Rides, Workouts, calendar and settings together stay far under 1 GB. Compute: 100 CU-hours a month is the one to watch if functions keep the database awake; unmeasured (unresolved), revisit when slice 1 runs.
- Not checked: whether Hobby terms allow this use (Vercel's Hobby plan is for non-commercial personal use). Check before inviting anyone outside the Owner's own group.

Nothing here contradicts the accounts design. Failure mode to design for: past the Blob or Neon limit, writes fail for up to 30 days. That is what the outbox's retry is for, and it must not affect Riding.

## 3. Rotating the token-encryption key

Vercel's rotation guide (https://vercel.com/docs/environment-variables/rotating-secrets, updated 2026-07-15) covers rotating a credential held at a third party: generate the new one, replace the variable, redeploy, then invalidate the old one. Its rules that matter here: changes "only apply to new deployments", and old deployments keep the old value. Vercel gives no way to hold two values in one variable or to read a Secret back, and a variable may total 64 KB (https://vercel.com/docs/environment-variables).

That guide assumes the old credential can simply be invalidated. Our key encrypts data at rest, so replacing the value would make every stored token unreadable. The sources do not prescribe a scheme, so the following is a design recommendation, not a sourced fact:

- Hold keys as `TOKEN_KEY_<version>` variables (for example `TOKEN_KEY_1`, `TOKEN_KEY_2`) and `TOKEN_KEY_CURRENT=2`.
- Store the key version beside each encrypted token. Decrypt with the key named by the row; encrypt new tokens with the current key.
- Rotate: add the new key variable, set `TOKEN_KEY_CURRENT`, redeploy. A script (run by the Owner) re-encrypts rows still on the old version; only once none remain, delete the old key variable and redeploy.
- Rollout order matters because old deployments keep old values: add the new key to every deployment before anything writes with it.
- If a key leaks, the stored tokens are not safe: the same script re-encrypts them, and Riders' Spotify, Apple Music and intervals.icu connections are also revoked at the provider.

This is the "tagging each stored token with its key version" the ticket suggested, and it fits the accounts design as the "documented rotation step".

## 4. Spotify and Apple Music terms on storing tokens server-side

Spotify (Developer Terms, https://developer.spotify.com/terms, read 2026-11-15):

- Storing a Rider's tokens on a server is not forbidden in the text read. Security Codes must be kept "in a secure manner not accessible by third parties" (VI.1.2), with "industry standard security and protections" (V.10).
- "You will only request the data you need" (V.3); personal data only "for as long as is necessary to provide your SDA" (V.7); "Do not store Spotify Content indefinitely" (IV.3.1).
- When a user disconnects, "delete and no longer request or process any of that user's Spotify Personal Data" (V.8), within five days (Appendix A, 5(c)). Security incidents must be reported to Spotify within 24 hours (Appendix A, 9).
- Unresolved: whether an access or refresh token counts as "Spotify Personal Data". Treat it as if it does.

Apple (Developer Program License Agreement, https://developer.apple.com/support/terms/apple-developer-program-license-agreement/, section 3.3.6(D), read 2026-11-15, first 200,000 of 661,172 characters):

- MusicKit must not be used "for purposes unrelated to facilitating access to Your end users' Apple Music subscriptions"; users' metadata such as playlists "may be used only to provide a service or function that is clearly disclosed to end users"; MusicKit Content may not be downloaded, uploaded or synchronised with other content.
- The excerpt read has no rule on the Music User Token or on keeping it on a server. **Unresolved.** The remaining 461,172 characters, Attachment 3 and the MusicKit documentation were not read.
- The Music Source choices (playlist identifiers) are Rider data, not MusicKit Content, but whether storing playlist names or tracks counts as "MusicKit Content" is unresolved; store only identifiers, as the Apple Music design already does if it applies.

## Contradictions with the accounts design, and the plan

One refinement, applied to the design: Spotify requires deleting a disconnected Rider's data within five days, while the design kept delete markers 30 days. A disconnect (and account deletion) must delete the stored tokens at once, not leave a marker; the marker rule applies to Workouts, Rides and similar records only. Nothing else contradicts the design.

Does the sliced plan still hold? Yes. (1) sign-in, database, functions and settings sync including connections; (2) Workouts, planned Workouts and the calendar; (3) finished Rides and history. Changes to carry into the tickets: slice 1 includes the key-version scheme above, immediate token deletion on disconnect, and the offline-with-expired-session browser test; account deletion and the privacy statement stay before any other Rider is invited, and the Hobby-terms and Apple token questions should be settled before that point too.
