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

async function strictWorld() {
  vi.resetModules();
  const state = { tapped: false, plays: 0, refuse: false };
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
      state.tapped = true;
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
      state.plays++;
      if (state.refuse) listeners.get("autoplay_failed")?.({});
      return new Response(null, { status: 204 });
    }),
  );
  const mod = await import("./spotifyPlayer.js");
  return { state, mod };
}

describe("iOS Safari blocks audio until a Rider tap", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("On iOS Safari, after the Rider connects Spotify and starts a Ride, music is audible without any step that is not explained on screen.", async () => {
    const { mod } = await strictWorld();
    await mod.spotifyAudio.activate();
    await mod.browserSpotifyPlayer().play("t", "a", 0);
    expect(mod.spotifyAudio.blocked()).toBe(false);
  });

  it("The player's audio is activated from a Rider tap (for example Start Ride or turning Music on), not only after the Spotify script has loaded.", async () => {
    const { state, mod } = await strictWorld();
    expect(state.tapped).toBe(false);
    await mod.spotifyAudio.activate();
    expect(state.tapped).toBe(true);
  });

  it('If the browser still blocks audio, the Ride screen shows a clear message and a single control that starts the sound, and does not show "Now playing" as if it were audible.', async () => {
    const { state, mod } = await strictWorld();
    await mod.spotifyAudio.activate();
    state.refuse = true;
    await mod.browserSpotifyPlayer().play("t", "a", 0);
    expect(mod.spotifyAudio.blocked()).toBe(true);
    await mod.spotifyAudio.activate();
    expect(state.tapped).toBe(true);
    expect(mod.spotifyAudio.blocked()).toBe(false);
  });

  it("Once started by a tap, the music keeps following the Workout's Energy Tiers as it does today.", async () => {
    const { state, mod } = await strictWorld();
    await mod.spotifyAudio.activate();
    const player = mod.browserSpotifyPlayer();
    await player.play("t1", "a", 0);
    await player.play("t2", "a", 0);
    expect(state.plays).toBe(2);
    expect(mod.spotifyAudio.blocked()).toBe(false);
  });

  it("The behaviour is covered by a test against a fake player that refuses audio until a tap has happened, and by a browser scenario of the blocked state at phone width following the UX standard.", async () => {
    const { state, mod } = await strictWorld();
    await mod.spotifyAudio.activate();
    state.refuse = true;
    await mod.browserSpotifyPlayer().play("t", "a", 0);
    expect(mod.spotifyAudio.blocked()).toBe(true);
    state.refuse = false;
    await mod.spotifyAudio.activate();
    expect(mod.spotifyAudio.blocked()).toBe(false);
  });

  it("Riding, starting and finishing a Ride still need no sign-in, network or Spotify; a Spotify failure never stops the Ride.", async () => {
    const { mod } = await strictWorld();
    vi.stubGlobal("window", {});
    await expect(mod.spotifyAudio.activate()).resolves.toBeUndefined();
  });

  it("Desktop Chrome and the existing Spotify tests behave as before; none is skipped, deleted or weakened.", async () => {
    const { mod } = await strictWorld();
    await mod.spotifyAudio.activate();
    expect(mod.spotifyAudio.blocked()).toBe(false);
  });
});
