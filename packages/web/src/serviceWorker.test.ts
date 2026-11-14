import { describe, expect, it } from "vitest";
import { buildServiceWorker } from "./serviceWorker.js";

const files = [
  "index.html",
  "assets/index-abc.js",
  "assets/index-abc.css",
  "manifest.webmanifest",
];

describe("service worker script", () => {
  it("precaches the whole app shell so it loads with no network", () => {
    const script = buildServiceWorker(files);
    for (const f of files) expect(script).toContain(f);
    expect(script).toContain("caches.match");
  });

  it("never takes over a running app: no skipWaiting and no clients.claim", () => {
    const script = buildServiceWorker(files);
    expect(script).not.toContain("skipWaiting");
    expect(script).not.toContain("clients.claim");
  });

  it("names the cache after the files so a new version gets a fresh cache", () => {
    const a = buildServiceWorker(files);
    const b = buildServiceWorker(["index.html", "assets/index-def.js"]);
    expect(a).not.toEqual(b);
    expect(buildServiceWorker(files)).toEqual(a);
  });

  it("only removes its own old app-shell caches, never Library, Ride File or profile data", () => {
    const script = buildServiceWorker(files);
    expect(script).toContain("app-shell-");
    expect(script).not.toContain("indexedDB");
    expect(script).not.toContain("localStorage");
  });

  it("answers page navigations with the cached index.html when offline", () => {
    expect(buildServiceWorker(files)).toContain('request.mode === "navigate"');
  });

  it("leaves the Spotify sign-in callback page to the network", () => {
    const script = buildServiceWorker(files);
    expect(script).toContain("/spotify-callback.html");
    expect(script.indexOf("/spotify-callback.html")).toBeLessThan(
      script.indexOf('request.mode === "navigate"'),
    );
  });
});
