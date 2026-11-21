import type { MusicProvider } from "./music.js";

export interface TokenPlayer {
  play(token: string, trackId: string, offsetSeconds: number): Promise<void>;
  pause(token: string): Promise<void>;
  resume(token: string): Promise<void>;
  setVolume(token: string, volume: number): Promise<void>;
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

const chains = new WeakMap<TokenPlayer, { tail: Promise<void> }>();

export class PlayerMusicProvider implements MusicProvider {
  readonly connected = true;
  private readonly chain: { tail: Promise<void> };
  private volume = 1;
  private muted = false;
  private readonly listeners = new Set<(message: string) => void>();

  constructor(private readonly o: PlayerMusicProviderOptions) {
    const shared = chains.get(o.player) ?? { tail: Promise.resolve() };
    chains.set(o.player, shared);
    this.chain = shared;
  }

  play(trackId: string, offsetSeconds: number): void {
    this.queue(async (token) => {
      await this.o.player.setVolume(token, 0);
      await this.o.player.play(token, trackId, offsetSeconds);
      await this.rampUp(token);
    });
  }

  fadeOut(): void {
    this.queue(async (token) => {
      await this.rampDown(token);
      await this.o.player.pause(token);
    });
  }

  pause(): void {
    this.fadeOut();
  }

  resume(): void {
    this.queue(async (token) => {
      await this.o.player.setVolume(token, 0);
      await this.o.player.resume(token);
      await this.rampUp(token);
    });
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    const level = this.effectiveVolume();
    this.queue((token) => this.o.player.setVolume(token, level));
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    const level = this.effectiveVolume();
    this.queue((token) => this.o.player.setVolume(token, level));
  }

  onFailure(listener: (message: string) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private async rampUp(token: string): Promise<void> {
    for (let i = 1; i <= FADE_STEPS; i++) {
      await this.o.wait(FADE_MS / FADE_STEPS);
      await this.o.player.setVolume(
        token,
        (this.effectiveVolume() * i) / FADE_STEPS,
      );
    }
  }

  private async rampDown(token: string): Promise<void> {
    const from = this.effectiveVolume();
    for (let i = FADE_STEPS - 1; i >= 0; i--) {
      await this.o.player.setVolume(token, (from * i) / FADE_STEPS);
      await this.o.wait(FADE_MS / FADE_STEPS);
    }
  }

  private effectiveVolume(): number {
    return this.muted ? 0 : this.volume;
  }

  private queue(command: (token: string) => Promise<void>): void {
    this.chain.tail = this.chain.tail.then(async () => {
      try {
        const token = await this.o.token();
        if (!token) throw this.o.signedOut();
        await command(token);
      } catch (e) {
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
  startedWithoutToken: boolean;
}

export function fakeTokenPlayer(
  rejected: () => Error = () => new Error("rejected"),
): FakeTokenPlayer {
  const calls: PlayerCall[] = [];
  const check = (token: string) => {
    if (token) return;
    player.startedWithoutToken = true;
    throw rejected();
  };
  const player: FakeTokenPlayer = {
    calls,
    broken: null,
    startedWithoutToken: false,
    async play(token, trackId, offset) {
      check(token);
      if (player.broken) throw player.broken;
      calls.push({ type: "play", trackId, offset });
    },
    async pause(token) {
      check(token);
      if (player.broken) throw player.broken;
      calls.push({ type: "pause" });
    },
    async resume(token) {
      check(token);
      if (player.broken) throw player.broken;
      calls.push({ type: "resume" });
    },
    async setVolume(token, volume) {
      check(token);
      if (player.broken) throw player.broken;
      calls.push({ type: "setVolume", volume });
    },
  };
  return player;
}
