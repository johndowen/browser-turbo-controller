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
  if (url.pathname.endsWith("/spotify-callback.html")) return;
  if (request.mode === "navigate") {
    event.respondWith(caches.match("index.html").then((hit) => hit || fetch(request)));
    return;
  }
  event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
});
`;
}
