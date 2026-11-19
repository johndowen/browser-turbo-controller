import { type CoachStyle, coachClipLines, coachClipPath } from "@turbo/core";
import type { CoachVoice } from "./coachSpeaker.js";

const COACH_CLIP_CACHE = "turbo-coach-clips";

export interface ClipStore {
  match(url: string): Promise<Blob | null>;
  put(url: string, blob: Blob): Promise<void>;
}

export interface ClipPlayer {
  play(
    clip: Blob,
    volume: number,
    onDone: (ok: boolean) => void,
  ): { stop(): void };
}

export function browserClipStore(): ClipStore | null {
  if (typeof caches === "undefined") return null;
  const open = () => caches.open(COACH_CLIP_CACHE);
  return {
    async match(url) {
      const hit = await (await open()).match(url);
      return hit ? hit.blob() : null;
    },
    async put(url, blob) {
      await (await open()).put(url, new Response(blob));
    },
  };
}

export function browserClipPlayer(): ClipPlayer | null {
  if (typeof Audio === "undefined" || typeof URL.createObjectURL !== "function")
    return null;
  return {
    play(clip, volume, onDone) {
      const url = URL.createObjectURL(clip);
      const audio = new Audio(url);
      audio.volume = volume;
      const end = (ok: boolean) => {
        URL.revokeObjectURL(url);
        onDone(ok);
      };
      audio.onended = () => end(true);
      audio.onerror = () => end(false);
      audio.play().catch((e: unknown) => {
        end(!(e instanceof DOMException && e.name === "NotAllowedError"));
      });
      return { stop: () => audio.pause() };
    },
  };
}

export function createClipCache(
  fetchClip: (url: string) => Promise<Response>,
  store: ClipStore | null,
  base = "",
) {
  const clips = new Map<string, Blob>();
  const urlOf = (text: string) => `${base}${coachClipPath(text)}`;
  return {
    async prepare(style: CoachStyle): Promise<void> {
      await Promise.all(
        coachClipLines(style).map(async ({ text }) => {
          if (clips.has(text)) return;
          const url = urlOf(text);
          try {
            const cached = await store?.match(url);
            if (cached) {
              clips.set(text, cached);
              return;
            }
            const response = await fetchClip(url);
            if (!response.ok) return;
            const blob = await response.blob();
            if (!blob.type.startsWith("audio/")) return;
            clips.set(text, blob);
            await store?.put(url, blob);
          } catch {
            return;
          }
        }),
      );
    },
    get(text: string): Blob | null {
      return clips.get(text) ?? null;
    },
  };
}

export function clipVoice(
  clips: { get(text: string): Blob | null },
  player: ClipPlayer,
  fallback: CoachVoice | null,
): CoachVoice {
  let playing: { stop(): void } | null = null;
  return {
    speak(text, volume, onDone, report) {
      const clip = clips.get(text);
      if (!clip && fallback)
        return fallback.speak(text, volume, onDone, report);
      if (!clip) {
        report?.({ voice: "none", clip: "missing" });
        return onDone(false);
      }
      report?.({ voice: "clip", clip: "played" });
      playing = player.play(clip, volume, (ok) => {
        playing = null;
        if (ok) return onDone(ok);
        if (!fallback) {
          report?.({ voice: "none", clip: "failed" });
          return onDone(ok);
        }
        report?.({ voice: "built-in", clip: "failed" });
        fallback.speak(text, volume, onDone);
      });
    },
    cancel() {
      playing?.stop();
      playing = null;
      fallback?.cancel();
    },
  };
}
