import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browserSpotifyPlayer } from "./spotifyPlayer.js";

interface Made {
  disconnected: boolean;
  paused: number;
}

function installSdk(made: Made[]) {
  class FakePlayer {
    private readonly state: Made = { disconnected: false, paused: 0 };
    private ready: ((d: unknown) => void) | null = null;
    constructor() {
      made.push(this.state);
    }
    connect() {
      queueMicrotask(() => this.ready?.({ device_id: `dev${made.length}` }));
      return Promise.resolve(true);
    }
    disconnect() {
      this.state.disconnected = true;
    }
    pause() {
      this.state.paused++;
      return Promise.resolve();
    }
    resume() {
      return Promise.resolve();
    }
    setVolume() {
      return Promise.resolve();
    }
    activateElement() {
      return Promise.resolve();
    }
    addListener(event: string, listener: (d: unknown) => void) {
      if (event === "ready") this.ready = listener;
    }
  }
  vi.stubGlobal("window", { Spotify: { Player: FakePlayer } });
}

describe("the Spotify player shared by every genre and Ride", () => {
  const made: Made[] = [];
  beforeEach(() => {
    made.length = 0;
    installSdk(made);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 204 })),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates one device however many times a genre is chosen", async () => {
    for (let i = 0; i < 3; i++) {
      const player = browserSpotifyPlayer();
      await player.play("t", `track${i}`, 0);
    }
    expect(made).toHaveLength(1);
  });

  it("pausing after a genre change pauses the device that is playing", async () => {
    const first = browserSpotifyPlayer();
    await first.play("t", "a", 0);
    const second = browserSpotifyPlayer();
    await second.play("t", "b", 0);
    await second.pause("t");
    expect(made.filter((m) => !m.disconnected && m.paused === 0)).toHaveLength(
      0,
    );
  });

  it("returning Rider: a genuinely new Spotify object resets the shared player", async () => {
    await browserSpotifyPlayer().play("t", "a", 0);
    installSdk(made);
    await browserSpotifyPlayer().play("t", "b", 0);
    expect(made).toHaveLength(2);
  });
});

describe("the Spotify script loading after the first request", () => {
  const made: Made[] = [];
  beforeEach(() => {
    made.length = 0;
    vi.resetModules();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 204 })),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function lateScript() {
    const win: Record<string, unknown> = {};
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", {
      createElement: () => ({}),
      head: {
        append: () => {
          queueMicrotask(() => {
            installSdk(made);
            const ready = Reflect.get(win, "onSpotifyWebPlaybackSDKReady");
            const w: unknown = Reflect.get(globalThis, "window");
            if (typeof w === "object" && w !== null) {
              for (const [k, v] of Object.entries(win))
                if (k !== "Spotify") Reflect.set(w, k, v);
            }
            if (typeof ready === "function") ready();
          });
        },
      },
    });
  }

  it("new Rider: picking a genre then another before the script loaded builds one player and plays the new genre", async () => {
    lateScript();
    const { browserSpotifyPlayer: get } = await import("./spotifyPlayer.js");
    const first = get().play("t", "a", 0);
    const second = get().play("t", "b", 0);
    await Promise.all([first, second]);
    await get().play("t", "c", 0);
    expect(made).toHaveLength(1);
    const calls = vi.mocked(fetch).mock.calls;
    const last = calls[calls.length - 1]?.[1]?.body;
    expect(String(last)).toContain("spotify:track:c");
  });

  it("a player that never becomes ready is reported, not retried forever", async () => {
    vi.useFakeTimers();
    class Silent {
      connect() {
        return Promise.resolve(true);
      }
      activateElement() {
        return Promise.resolve();
      }
      addListener() {}
    }
    vi.stubGlobal("window", { Spotify: { Player: Silent } });
    const { browserSpotifyPlayer: get } = await import("./spotifyPlayer.js");
    const result = get().play("t", "a", 0);
    const assertion = expect(result).rejects.toMatchObject({
      kind: "unavailable",
    });
    await vi.advanceTimersByTimeAsync(11_000);
    await assertion;
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
});

describe("iOS Safari blocks audio until a Rider tap", () => {
  it("shows blocked when autoplay fails and clears it once a tap activates the element", async () => {
    vi.resetModules();
    let tapped = false;
    const listeners = new Map<string, (d: unknown) => void>();
    class StrictPlayer {
      connect() {
        queueMicrotask(() => listeners.get("ready")?.({ device_id: "d" }));
        return Promise.resolve(true);
      }
      disconnect() {}
      pause() {
        return Promise.resolve();
      }
      resume() {
        return Promise.resolve();
      }
      setVolume() {
        return Promise.resolve();
      }
      activateElement() {
        tapped = true;
        return Promise.resolve();
      }
      addListener(event: string, l: (d: unknown) => void) {
        listeners.set(event, l);
      }
    }
    vi.stubGlobal("window", { Spotify: { Player: StrictPlayer } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        listeners.get("autoplay_failed")?.({});
        return new Response(null, { status: 204 });
      }),
    );
    const { browserSpotifyPlayer: get, spotifyAudio } = await import(
      "./spotifyPlayer.js"
    );
    await spotifyAudio.activate();
    expect(tapped).toBe(true);
    await get().play("t", "a", 0);
    expect(spotifyAudio.blocked()).toBe(true);
    await spotifyAudio.activate();
    expect(spotifyAudio.blocked()).toBe(false);
    vi.unstubAllGlobals();
  });
});
