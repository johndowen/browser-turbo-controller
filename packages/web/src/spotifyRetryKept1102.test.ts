import { afterEach, expect, it, vi } from "vitest";
import { browserSpotifyPlayer } from "./spotifyPlayer.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("1102-S3 a play that Spotify accepts is sent at once, with one request", async () => {
  class P {
    private ready: ((d: unknown) => void) | null = null;
    connect() {
      queueMicrotask(() => this.ready?.({ device_id: "dev" }));
      return Promise.resolve(true);
    }
    disconnect() {}
    activateElement() {
      return Promise.resolve();
    }
    addListener(event: string, l: (d: unknown) => void) {
      if (event === "ready") this.ready = l;
    }
  }
  vi.stubGlobal("window", { Spotify: { Player: P } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 204 })),
  );
  await browserSpotifyPlayer().play("t", "a", 0);
  expect(vi.mocked(fetch).mock.calls).toHaveLength(1);
});
