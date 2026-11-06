# v1 targets Chromium browsers only (no iPad)

The app talks to the Turbo, heart-rate strap and power meter through Web Bluetooth, which only Chromium browsers (Chrome, Edge) provide on Mac, Windows, Linux and Android. Safari and every iOS/iPadOS browser use WebKit and cannot run it, so iPad is an explicit non-goal for v1. Supporting iPad later would need a native wrapper (for example Capacitor) or an iOS browser such as Bluefy.

The app is a client-only React + Vite SPA with local-only storage (no backend or accounts) in v1.
