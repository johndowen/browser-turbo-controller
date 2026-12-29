const hash = (text: string): string => {
  let h = 5381;
  for (let i = 0; i < text.length; i++)
    h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
};

export function buildServiceWorker(files: readonly string[]): string {
  const sorted = files
    .filter((f) => !f.endsWith(".map"))
    .filter((f) => !/(^|\/)(routeMap|maplibre)[^/]*\.(js|css|mjs)$/.test(f))
    .sort();
  const cacheName = `app-shell-${hash(sorted.join("\n"))}`;
  return `const CACHE = ${JSON.stringify(cacheName)};
const FILES = ${JSON.stringify(sorted)};

const clean = (res) =>
  res && res.redirected
    ? new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers })
    : res;

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        FILES.map((file) =>
          fetch(new Request(file, { cache: "reload" })).then((res) => {
            if (!res.ok) throw new Error("cannot cache " + file);
            return cache.put(file, clean(res));
          }),
        ),
      ),
    ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      const old = keys.filter((k) => k.startsWith("app-shell-") && k !== CACHE);
      return Promise.all(old.slice(0, -1).map((k) => caches.delete(k)));
    }),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/spotify-callback.html")) return;
  if (url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() =>
        caches.open(CACHE).then((cache) => cache.match("index.html")).then((hit) => clean(hit) || Response.error()),
      ),
    );
    return;
  }
  event.respondWith(caches.match(request).then((hit) => clean(hit) || fetch(request)));
});
`;
}
