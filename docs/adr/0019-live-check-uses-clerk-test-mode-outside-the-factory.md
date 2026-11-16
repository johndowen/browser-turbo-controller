# 0019. The live Clerk check uses Clerk's test mode and runs outside the factory

## Status

Accepted

## Context

A sign-in fix passed every check and still created no account on the real service. Fakes cannot prove the vendor behaves as assumed.

## Decision

`.github/workflows/live-check.yml` signs a test Rider up and in on the deployed site with Clerk test mode (an email with the `+clerk_test` suffix, code `424242`). It runs after every production deploy and on demand, in GitHub Actions only, so the factory never holds a Clerk key. It needs only the public publishable key already in the build. An optional `CLERK_SECRET_KEY` secret deletes the test user afterwards; without it the user is left and the result says so. The result is commented on the deployed pull request, with a plain line that the Google path was not covered: test mode cannot use Google, so it stays a human ticket.

## Consequences

The check lives in `live/`, outside the normal e2e suite. The repository variable `LIVE_SITE_URL` names the deployed site.
