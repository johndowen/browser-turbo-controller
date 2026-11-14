export type MusicProblem = "not-premium" | "signed-out" | "offline";

export interface MusicProvider {
  readonly connected: boolean;
  readonly problem?: MusicProblem;
  play(trackId: string, offsetSeconds: number): void;
  fadeOut(): void;
  pause(): void;
  resume(): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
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
  readonly commands: readonly MusicCommand[];
  connected: boolean;
  problem?: MusicProblem;
  failNextPlay(message?: string): void;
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
