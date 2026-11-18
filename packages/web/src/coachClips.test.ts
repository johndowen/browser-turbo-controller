import { coachClipLines, coachClipPath } from "@turbo/core";
import { describe, expect, it } from "vitest";
import {
  type ClipPlayer,
  type ClipStore,
  clipVoice,
  createClipCache,
} from "./coachClips.js";
import type { CoachVoice } from "./coachSpeaker.js";

const audio = () => new Blob(["x"], { type: "audio/mpeg" });
const memoryStore = (): ClipStore & { keys(): string[] } => {
  const m = new Map<string, Blob>();
  return {
    match: async (u) => m.get(u) ?? null,
    put: async (u, b) => {
      m.set(u, b);
    },
    keys: () => [...m.keys()],
  };
};

function voices() {
  const log: string[] = [];
  const fallback: CoachVoice = {
    speak: (t, _v, done) => {
      log.push(`voice:${t}`);
      done(true);
    },
    cancel: () => log.push("voice-cancel"),
  };
  const player: ClipPlayer = {
    play: (_c, _v, done) => {
      log.push("clip");
      done(true);
      return { stop: () => log.push("clip-stop") };
    },
  };
  return { log, fallback, player };
}

describe("Coach voice clips", () => {
  it("plays a cached clip and speaks a line with no clip by the built-in voice", async () => {
    const { log, fallback, player } = voices();
    const text = "Next interval in ten seconds. Get ready.";
    const cache = createClipCache(
      async (u) =>
        u.endsWith(coachClipPath(text))
          ? new Response(audio())
          : new Response("", { status: 404 }),
      null,
    );
    await cache.prepare("encouraging");
    const voice = clipVoice(cache, player, fallback);
    voice.speak(text, 1, () => undefined);
    voice.speak("Harden up!", 1, () => undefined);
    expect(log).toEqual(["clip", "voice:Harden up!"]);
  });

  it("fetches only the chosen style's clips and keeps them cached for later Rides", async () => {
    const store = memoryStore();
    const fetched: string[] = [];
    const fetchClip = async (u: string) => {
      fetched.push(u);
      return new Response(audio());
    };
    await createClipCache(fetchClip, store).prepare("aggressive");
    const expected = coachClipLines("aggressive").map((l) =>
      coachClipPath(l.text),
    );
    expect(fetched.sort()).toEqual([...expected].sort());
    expect(store.keys().sort()).toEqual([...expected].sort());
    const encouragingOnly = coachClipLines("encouraging")
      .map((l) => coachClipPath(l.text))
      .filter((path) => !expected.includes(path));
    expect(encouragingOnly.length).toBeGreaterThan(0);
    for (const path of encouragingOnly) expect(fetched).not.toContain(path);
  });

  it("plays every cached clip with the network off", async () => {
    const store = memoryStore();
    await createClipCache(async () => new Response(audio()), store).prepare(
      "encouraging",
    );
    const offline = createClipCache(async () => {
      throw new Error("offline");
    }, store);
    await offline.prepare("encouraging");
    for (const line of coachClipLines("encouraging"))
      expect(offline.get(line.text)).not.toBeNull();
  });

  it("falls back to the built-in voice when a clip fails to play", () => {
    const log: string[] = [];
    const fallback: CoachVoice = {
      speak: (t, _v, done) => {
        log.push(t);
        done(true);
      },
      cancel: () => undefined,
    };
    const voice = clipVoice(
      { get: () => audio() },
      {
        play: (_c, _v, done) => {
          done(false);
          return { stop: () => undefined };
        },
      },
      fallback,
    );
    voice.speak("Hi", 1, () => undefined);
    expect(log).toEqual(["Hi"]);
  });

  it("ignores a response that is not audio", async () => {
    const cache = createClipCache(
      async () =>
        new Response("<html>", { headers: { "content-type": "text/html" } }),
      null,
    );
    await cache.prepare("encouraging");
    expect(cache.get(coachClipLines("encouraging")[0]?.text ?? "")).toBeNull();
  });
});
