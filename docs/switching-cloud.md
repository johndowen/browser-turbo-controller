# Switching cloud

btc deploys to Cloudflare or Vercel. One repository variable chooses.

## How to switch

1. In the repository settings, set the variable `DEPLOY_TARGET` to `cloudflare` or `vercel` (empty means `vercel`).
2. Set the variable `LIVE_SITE_URL` to the address the smoke check opens.
3. Run "CI and deploy" for the newest commit of main.

## GitHub secrets each cloud needs

- Cloudflare: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_DATABASE_URL`, `CLERK_SECRET_KEY`, `TOKEN_KEYS` (and the variables below).
- Vercel: `VERCEL_TOKEN`, `TOKEN_KEYS` (and the variables `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`).

## Repository variables the Cloudflare build needs

`VITE_CLERK_PUBLISHABLE_KEY`, `VITE_SPOTIFY_CLIENT_ID`, `VITE_APPLE_MUSIC_TOKEN` and `VITE_SENTRY_DSN`. The build bakes them into the app.

The Spotify app must list `<address>/spotify-callback.html` as a redirect URI for each address btc runs on.

`TOKEN_KEYS` is the same for both clouds: the Vercel build sets Vercel's production value from the GitHub secret.

## Where secrets live

Secrets are only ever set in GitHub, never typed into a cloud dashboard. The `TOKEN_KEYS` key is backed up in 1Password.
