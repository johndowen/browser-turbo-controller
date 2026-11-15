# v1 targets Chromium browsers only (no iPad)

The app talks to the Turbo, heart-rate strap and power meter through Web Bluetooth, which only Chromium browsers (Chrome, Edge) provide on Mac, Windows, Linux and Android. Safari and every iOS/iPadOS browser use WebKit and cannot run it, so iPad is an explicit non-goal for v1. Supporting iPad later would need a native wrapper (for example Capacitor) or an iOS browser such as Bluefy.

The app began as a client-only React + Vite SPA with local-only storage (no backend or accounts). That local-only model is superseded by [ADR 0013](0013-cloud-database-replica-with-offline-first-riding.md): Riders sign in and their data is replicated to a cloud database, and riding stays offline-first.
