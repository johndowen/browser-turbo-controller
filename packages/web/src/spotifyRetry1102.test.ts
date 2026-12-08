import { afterEach, beforeEach, expect, it, vi } from "vitest";

class FakePlayer {
  private ready: ((d: unknown) => void) | null = null;
  connect() {
    queueMicrotask(() => this.ready?.({ device_id: "dev" }));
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
    return Promise.resolve();
  }
  addListener(event: string, listener: (d: unknown) => void) {
    if (event === "ready") this.ready = listener;
  }
}

function answers(...replies: Array<[number, string?]>) {
  const queue = [...replies];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      const [status, retryAfter] = queue.shift() ?? [204];
      return new Response(null, {
        status,
        headers: retryAfter === undefined ? {} : { "Retry-After": retryAfter },
      });
    }),
  );
}

async function freshPlayer() {
  vi.resetModules();
  vi.stubGlobal("window", { Spotify: { Player: FakePlayer } });
  const { browserSpotifyPlayer } = await import("./spotifyPlayer.js");
  return browserSpotifyPlayer();
}

const sent = () => vi.mocked(fetch).mock.calls.length;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("1102-S1 a 429 with Retry-After: 30 sends nothing for 30 seconds, then retries once", async () => {
  answers([429, "30"], [204]);
  const player = await freshPlayer();
  const done = player.play("t", "a", 0).catch(() => "failed");
  await vi.advanceTimersByTimeAsync(29_900);
  expect(sent()).toBe(1);
  await vi.advanceTimersByTimeAsync(200);
  expect(sent()).toBe(2);
  await done;
  await vi.advanceTimersByTimeAsync(120_000);
  expect(sent()).toBe(2);
});

it("1102-S2 a 429 without Retry-After waits at least 5 seconds, doubling up to 60 seconds", async () => {
  const times: number[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      times.push(Date.now());
      return new Response(null, { status: 429 });
    }),
  );
  const player = await freshPlayer();
  for (let i = 0; i < 5; i++) {
    const run = player.play("t", "a", 0).catch(() => "failed");
    for (let s = 0; s < 400 && times.length < 2 * (i + 1); s++)
      await vi.advanceTimersByTimeAsync(1000);
    await run;
  }
  const gaps = times.slice(1).map((t, i) => t - (times[i] ?? 0));
  expect(gaps[0]).toBeGreaterThanOrEqual(5_000);
  expect(gaps[1]).toBeGreaterThanOrEqual(10_000);
  expect(gaps[2]).toBeGreaterThanOrEqual(20_000);
  expect(Math.max(...gaps)).toBeLessThanOrEqual(61_000);
  expect(gaps[gaps.length - 1]).toBeGreaterThanOrEqual(60_000);
});
