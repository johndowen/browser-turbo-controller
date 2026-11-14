import type { MusicProvider } from "./music.js";

export interface TokenPlayer {
  play(token: string, trackId: string, offsetSeconds: number): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  setVolume(volume: number): Promise<void>;
}

export const FADE_MS = 600;
const FADE_STEPS = 6;

export interface PlayerMusicProviderOptions {
  readonly token: () => Promise<string | null>;
  readonly player: TokenPlayer;
  readonly wait: (ms: number) => Promise<void>;
  readonly signedOut: () => Error;
  readonly describe: (e: unknown) => string;
}

export class PlayerMusicProvider implements MusicProvider {
  readonly connected = true;
  private chain: Promise<void> = Promise.resolve();
  private volume = 1;
  private muted = false;
  private failed = false;
  private readonly listeners = new Set<(message: string) => void>();

  constructor(private readonly o: PlayerMusicProviderOptions) {}

  play(trackId: string, offsetSeconds: number): void {
    this.queue(async () => {
      const token = await this.o.token();
      if (!token) throw this.o.signedOut();
      await this.o.player.setVolume(this.effectiveVolume());
      await this.o.player.play(token, trackId, offsetSeconds);
    });
  }

  fadeOut(): void {
    this.queue(async () => {
      const from = this.effectiveVolume();
      for (let i = FADE_STEPS - 1; i >= 0; i--) {
        await this.o.player.setVolume((from * i) / FADE_STEPS);
        await this.o.wait(FADE_MS / FADE_STEPS);
      }
      await this.o.player.pause();
    });
  }

  pause(): void {
    this.queue(() => this.o.player.pause());
  }

  resume(): void {
    this.queue(() => this.o.player.resume());
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    const level = this.effectiveVolume();
    this.queue(() => this.o.player.setVolume(level));
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    const level = this.effectiveVolume();
    this.queue(() => this.o.player.setVolume(level));
  }

  onFailure(listener: (message: string) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private effectiveVolume(): number {
    return this.muted ? 0 : this.volume;
  }

  private queue(command: () => Promise<void>): void {
    this.chain = this.chain.then(async () => {
      if (this.failed) return;
      try {
        await command();
      } catch (e) {
        this.failed = true;
        const message = this.o.describe(e);
        for (const l of this.listeners) l(message);
      }
    });
  }
}

export type PlayerCall =
  | { readonly type: "play"; readonly trackId: string; readonly offset: number }
  | { readonly type: "pause" }
  | { readonly type: "resume" }
  | { readonly type: "setVolume"; readonly volume: number };

export interface FakeTokenPlayer extends TokenPlayer {
  readonly calls: PlayerCall[];
  broken: Error | null;
}

export function fakeTokenPlayer(): FakeTokenPlayer {
  const calls: PlayerCall[] = [];
  const player: FakeTokenPlayer = {
    calls,
    broken: null,
    async play(_token, trackId, offset) {
      if (player.broken) throw player.broken;
      calls.push({ type: "play", trackId, offset });
    },
    async pause() {
      if (player.broken) throw player.broken;
      calls.push({ type: "pause" });
    },
    async resume() {
      if (player.broken) throw player.broken;
      calls.push({ type: "resume" });
    },
    async setVolume(volume) {
      if (player.broken) throw player.broken;
      calls.push({ type: "setVolume", volume });
    },
  };
  return player;
}
