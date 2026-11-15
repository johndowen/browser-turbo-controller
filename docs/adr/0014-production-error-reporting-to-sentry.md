# Production errors are reported to Sentry, with nothing about the Rider

The Owner learns about failures Riders never report by sending unhandled errors, unhandled promise rejections and crashes caught by the crash screen to Sentry from production builds. Handled failures (a Bluetooth connect that fails, a sync that fails) are not reported. Session replay and performance tracing are off, and volume is limited by duplicate suppression, a per-session cap (see Volume) and by ignoring browser noise such as extension errors.

## What is collected

Only: the error type, its message (scrubbed), the stack frames (function, line, column, file path without query), the page path, the release and the time. The release is the commit SHA, compiled into the bundle at build time.

## What must never be sent

- Spotify or intervals.icu data of any kind, and any token or sign-in code.
- Ride content: heart rate, power, cadence, workouts, ride history, names.
- Bluetooth device details: names, addresses, identifiers, and the Bluetooth log.
- Any URL with a query string or fragment. Every URL is reduced to its path.

Reports are built by allow-listing fields, not by removing known bad ones: user, request headers, cookies, breadcrumbs, contexts, tags and extra data are dropped, and message text has URLs reduced to paths and token-like values redacted. **Adding any such field needs a new ADR.**

## IP address and location

A report carries no IP address and no location. The app never sends an address; Sentry infers one (and a town and country from it) on its own side from the request, and creates a `user` tag from it. So every report is sent with an explicit "no address" user (`0.0.0.0`) and no other user field, which stops that inference. This rule holds even if the Sentry project setting "Prevent Storing of IP Addresses" is off; that setting is a second layer, not the guarantee.

Review of the other default fields: user, request headers, cookies, query string, breadcrumbs, tags, contexts (browser, OS, device), extra data, SDK info and modules are all dropped by the allow-list, and the integrations that would add them are not enabled. The page URL is reduced to its path.

## Volume

Every error that reaches the reporting code is sent: there is no sampling. An earlier 50% sample rate lost first occurrences (two single test errors sent nothing), and at tens of Riders the volume is far below any plan limit, so losing half of all crashes bought nothing. The quota is protected instead by duplicate suppression (identical consecutive errors are collapsed) and by a cap of 20 reports per browser session (page load), so a crash loop cannot flood the plan. Sentry's server-side rate limits and spike protection are a further safeguard, set in the project. A test fails if the sample rate drops below 1.

## Where it runs

Only in production builds with a Sentry address (`VITE_SENTRY_DSN`) set, which is set for the Vercel production environment only. Development, tests and preview deployments have none, so reporting does nothing and the app starts normally. If Sentry is blocked or unreachable the app behaves as before: reporting never throws and never shows the Rider anything.

The SDK lives in the web package only; the core package stays free of it.

## Source maps

Builds generate hidden source maps (no `sourceMappingURL` comment). The production deploy workflow uploads them to Sentry under the commit SHA release, then deletes every `.map` file before `vercel deploy`, so they are never served. The upload skips with a log line when `SENTRY_AUTH_TOKEN` (a secret on the `production` environment), `SENTRY_ORG` or `SENTRY_PROJECT` (variables) is missing. The service worker never lists `.map` files. Sentry keeps each release's maps, so reports from old builds still resolve.
