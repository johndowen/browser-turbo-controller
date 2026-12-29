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

  it("never lists a source map, so Riders do not cache them and install cannot fail on deleted ones", () => {
    const script = buildServiceWorker([
      ...files,
      "assets/index-abc.js.map",
      "assets/x.css.map",
    ]);
    expect(script).not.toContain(".js.map");
    expect(script).not.toContain(".css.map");
    expect(script).toContain("assets/index-abc.js");
  });

  it("activates a new version at once, without clients.claim or a reload", () => {
    const script = buildServiceWorker(files);
    expect(script).toContain("skipWaiting");
    expect(script).not.toContain("clients.claim");
    expect(script).not.toContain("navigate()");
  });

  it("keeps the previous version's cache so a Ride in progress still loads its files", () => {
    expect(buildServiceWorker(files)).toContain("old.slice(0, -1)");
  });

  it("asks the network first for pages, so a new deploy shows on a normal reload", () => {
    const script = buildServiceWorker(files);
    const nav = script.slice(script.indexOf('request.mode === "navigate"'));
    expect(nav.indexOf("fetch(request)")).toBeLessThan(
      nav.indexOf('match("index.html")'),
    );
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

  it("never answers or caches the Remote handshake", () => {
    const listeners: Record<string, (event: unknown) => void> = {};
    const fake = {
      location: { origin: "https://app.test" },
      addEventListener: (name: string, fn: (event: unknown) => void) => {
        listeners[name] = fn;
      },
    };
    new Function("self", "caches", "fetch", buildServiceWorker(files))(
      fake,
      { match: async () => undefined },
      async () => undefined,
    );
    const answered: string[] = [];
    for (const path of ["/api/handshake?key=k&slot=offer", "/index.html"]) {
      listeners.fetch?.({
        request: {
          method: "GET",
          url: `https://app.test${path}`,
          mode: "cors",
        },
        respondWith: () => answered.push(path),
      });
    }
    expect(answered).toEqual(["/index.html"]);
  });

  it("leaves the Spotify sign-in callback page to the network", () => {
    const script = buildServiceWorker(files);
    expect(script).toContain("/spotify-callback.html");
    expect(script.indexOf("/spotify-callback.html")).toBeLessThan(
      script.indexOf('request.mode === "navigate"'),
    );
  });

  it("2248-S2 a saved redirected copy is answered with a clean one", async () => {
    const listeners: Record<string, (event: unknown) => void> = {};
    const fake = {
      location: { origin: "https://app.test" },
      addEventListener: (name: string, fn: (event: unknown) => void) => {
        listeners[name] = fn;
      },
    };
    const saved = new Response("<p>saved</p>", {
      status: 200,
      headers: { "content-type": "text/html" },
    });
    Object.defineProperty(saved, "redirected", { value: true });
    new Function("self", "caches", "fetch", buildServiceWorker(files))(
      fake,
      {
        open: async () => ({ match: async () => saved }),
        match: async () => saved,
      },
      async () => {
        throw new TypeError("offline");
      },
    );
    let answer: Promise<Response> | undefined;
    listeners.fetch?.({
      request: {
        method: "GET",
        url: "https://app.test/calendar",
        mode: "navigate",
      },
      respondWith: (p: Promise<Response>) => {
        answer = p;
      },
    });
    const res = await answer;
    expect(res?.redirected).toBe(false);
    expect(res?.status).toBe(200);
    expect(res?.headers.get("content-type")).toBe("text/html");
    expect(await res?.text()).toBe("<p>saved</p>");
  });
});
