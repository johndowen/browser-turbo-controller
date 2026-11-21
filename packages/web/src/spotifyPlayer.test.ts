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
});
