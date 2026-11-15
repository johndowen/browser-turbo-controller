# The Remote talks to the Ride peer-to-peer over WebRTC, paired by QR code

A Rider can control an Indoor Ride from a phone or tablet (the Remote) while the Ride runs on a Chromium computer that drives the Turbo. iOS cannot run the Ride itself ([ADR 0002](0002-chromium-desktop-only-web-bluetooth.md)), but Safari can be a Remote. A browser tab cannot listen on the local network, so the two pages connect over a WebRTC data channel, directly across the home Wi-Fi. The Ride's commands and status, including the live power, heart rate and cadence the Remote shows each second, never pass through any server.

**The handshake needs a meeting point, and it is ours.** Before a direct connection opens, the two pages must swap a short description of themselves. It changes on every connection, and a laptop browser can receive nothing except what it fetches, so something both can reach has to hold it for a few seconds. One small Vercel function does this, keeping each message in Vercel's Runtime Cache for about 60 seconds. There is no database and no third-party service: Runtime Cache is part of the Vercel functions we already deploy to. The function is written against a small message-store interface, so locally and in tests the Vite dev server and the end-to-end test server serve the same function with an in-memory store, and nothing needs Vercel to run. The cache can drop an entry early; the handshake then simply retries. A public STUN server helps the devices find each other on the network; it sees only IP addresses.

**Pairing is a QR code, and it needs no sign-in.** The host shows a QR code on the Devices screen; scanning it opens the Remote page with a pairing secret, and both keep that secret so the Remote reconnects on every later Ride until the Rider Forgets it. One Remote per host browser. The handshake function is therefore not behind sign-in: the secret is its only authorisation, the key it derives is unguessable, messages expire quickly, and it accepts nothing but connection details. This keeps the promise of [ADR 0013](0013-cloud-database-replica-with-offline-first-riding.md) that a signed-out Rider loses nothing, and the Remote does not wait for the accounts work to land.

**The Ride never depends on the Remote.** A lost connection never pauses or changes the Ride; the host shows a quiet note and its own controls keep working. The Remote sends explicit commands (Pause or Resume, never a toggle; Skip and Lap carry the Lap they were aimed at), so a delayed or repeated message cannot undo itself or skip twice.

## Considered options

- **A local relay program on the host**: works without internet, but the Rider would install and run software beside the browser. Rejected: the app is a web page with nothing to install.
- **A third-party broker or realtime service** (PeerJS's public broker, Ably, Pusher): least code, but a new outside service, which the project ruled out for this.
- **A store such as Postgres or Redis for the handshake**: Postgres arrives with the accounts work but was not yet on `main`, and a new store for a few seconds of messages was not wanted.
- **Swapping the handshake by QR code in both directions**: needs no server, but needs a webcam on the computer and two scans before every Ride.

## Consequences

- The Remote is a same-Wi-Fi feature. With no TURN relay, a phone on mobile data usually cannot reach the host; the Remote says so in plain words.
- Connecting needs the internet for the handshake, though the commands then stay on the local network.
- Testing with a real phone against a local dev server needs it served on the Wi-Fi address over HTTPS, because iOS restricts insecure pages; a dev command provides this.
- Playwright tests the Remote only Chromium-to-Chromium; a real iPhone or iPad is checked by hand.
