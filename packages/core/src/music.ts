/**
 * The music provider interface (ADR 0009): what a Ride may ask of whatever
 * plays the Soundtrack. A Spotify adapter implements it for the app; the fake
 * below implements it for tests. Adding another provider means a new adapter
 * only.
 */
/** Why a provider cannot play: no Premium, sign-in expired, or no connection. */
export type MusicProblem = "not-premium" | "signed-out" | "offline";

export interface MusicProvider {
  /** True while the provider can play (signed in, account able to play). */
  readonly connected: boolean;
  /** Why it cannot play while not connected; absent when unknown. */
  readonly problem?: MusicProblem;
  /** Starts a track from the given offset in seconds. */
  play(trackId: string, offsetSeconds: number): void;
  /** Fades the playing track out briefly, then stops it. */
  fadeOut(): void;
  pause(): void;
  /** Continues the paused track from where it stopped. */
  resume(): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  /** Reports a failure to play; returns an unsubscribe function. */
  onFailure(listener: (message: string) => void): () => void;
}

export type MusicCommand =
  | { readonly type: "play"; readonly trackId: string; readonly offset: number }
  | { readonly type: "fadeOut" }
  | { readonly type: "pause" }
  | { readonly type: "resume" }
  | { readonly type: "setVolume"; readonly volume: number }
  | { readonly type: "setMuted"; readonly muted: boolean };

export interface FakeMusicProvider extends MusicProvider {
  /** Every command the provider was given, oldest first. */
  readonly commands: readonly MusicCommand[];
  connected: boolean;
  problem?: MusicProblem;
  /** Makes the next play() fail, as a non-Premium account or an outage would. */
  failNextPlay(message?: string): void;
  /** Reports a failure now, as a mid-Ride error would. */
  fail(message: string): void;
}

export function fakeMusicProvider(connected = true): FakeMusicProvider {
  const commands: MusicCommand[] = [];
  const listeners = new Set<(message: string) => void>();
  let failure: string | null = null;
  const fail = (message: string) => {
    for (const l of listeners) l(message);
  };
  return {
    commands,
    connected,
    play(trackId, offset) {
      if (failure !== null) {
        const message = failure;
        failure = null;
        fail(message);
        return;
      }
      commands.push({ type: "play", trackId, offset });
    },
    fadeOut: () => void commands.push({ type: "fadeOut" }),
    pause: () => void commands.push({ type: "pause" }),
    resume: () => void commands.push({ type: "resume" }),
    setVolume: (volume) => void commands.push({ type: "setVolume", volume }),
    setMuted: (muted) => void commands.push({ type: "setMuted", muted }),
    onFailure(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    failNextPlay(message = "Music could not play.") {
      failure = message;
    },
    fail,
  };
}
