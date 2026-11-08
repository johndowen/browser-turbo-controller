// Builds the text of the service worker that caches the app shell. Pure so it
// can be tested; the Vite plugin in pwa.ts writes it into the build output.
//
// Update rule: a new version installs in the background and then waits. It
// never calls skipWaiting or clients.claim, so it only takes over on the next
// launch (once every window of the old version is closed). A Ride in progress
// is therefore never replaced mid-Ride. The worker only touches its own
// "app-shell-" caches; Library, Ride File and profile data live in IndexedDB
// and local storage, which it never reads or writes.

const hash = (text: string): string => {
  let h = 5381;
  for (let i = 0; i < text.length; i++)
    h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
};

export function buildServiceWorker(files: readonly string[]): string {
  const sorted = [...files].sort();
  const cacheName = `app-shell-${hash(sorted.join("\n"))}`;
  return `const CACHE = ${JSON.stringify(cacheName)};
const FILES = ${JSON.stringify(sorted)};

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith("app-shell-") && k !== CACHE).map((k) => caches.delete(k))),
    ),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(caches.match("index.html").then((hit) => hit || fetch(request)));
    return;
  }
  event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
});
`;
}
