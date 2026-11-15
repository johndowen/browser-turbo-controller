# The app does not integrate with outside activity sites: the Rider uploads the FIT file by hand

The app does not integrate with outside activity sites other than intervals.icu ([ADR 0005](0005-intervals-icu-direct-upload.md)). It has no sign-in to them, no server functions for them, no stored credentials and no automatic upload, and it never reads anything from them. A Rider who wants a Ride on another site downloads its FIT file ([ADR 0001](0001-jsonl-ride-file-with-fit-export.md)) and uploads it by hand on that site's own upload page. The Ride History may offer a link that opens such a page, and nothing else touches the site.

This replaces an earlier version of this ADR that proposed a stateless Vercel backend to hold a client secret and exchange tokens for one such site. That backend was never built, and it is dropped.

**Why.** The API terms of such sites can be too strict for the app right now: limits on how long their data may be cached, bans on persistent storage and analytics, and bans on replicating their functionality. Complying would constrain how the app stores and uses Ride data, for a feature a Rider can do in a minute by hand. Because the app does not integrate, none of those terms apply to it.

**Consequences.** The app needs no backend for this, and whether the app has a backend at all is decided by [ADR 0013](0013-cloud-database-replica-with-offline-first-riding.md), not by this ADR. The Rider does one manual step per Ride they want on another site. Revisit this if a site's terms change or the manual step becomes a real cost.
