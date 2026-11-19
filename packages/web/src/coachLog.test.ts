import { memoryRideFile, Ride, simulatedTurbo } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { type ClipPlayer, clipVoice } from "./coachClips.js";
import {
  COACH_LOG_RIDES,
  type CoachLogStorage,
  clearCoachLog,
  coachLogger,
  readCoachLog,
  writeCoachLog,
} from "./coachLog.js";
import { type CoachVoice, createCoachSpeaker } from "./coachSpeaker.js";

function memoryStorage(): CoachLogStorage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
  };
}

function setup(opts: { clip: boolean; playOk: boolean }) {
  const turbo = simulatedTurbo();
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "W",
    text: "Warmup\n-1m 50%\n\nSets 2x\n-30s 100%\n-30s 50%",
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: memoryRideFile(),
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  for (let i = 0; i < 51; i++) {
    now += 1000;
    result.ride.tick();
  }
  const storage = memoryStorage();
  const spoken: string[] = [];
  const builtIn: CoachVoice = {
    speak: (text, _v, onDone, report) => {
      report?.({ voice: "built-in", clip: "missing" });
      spoken.push(text);
      onDone(true);
    },
    cancel: () => undefined,
  };
  const player: ClipPlayer = {
    play: (_c, _v, onDone) => {
      onDone(opts.playOk);
      return { stop: () => undefined };
    },
  };
  const clips = { get: () => (opts.clip ? new Blob(["x"]) : null) };
  const speaker = createCoachSpeaker(
    clipVoice(clips, player, builtIn),
    { duckMusic: () => undefined },
    () => undefined,
    coachLogger("ride-1", storage),
  );
  const tick = (on = true) =>
    speaker.tick({
      on,
      volume: 1,
      state: result.ride.state,
      over: false,
      coachStyle: "aggressive",
    });
  return { tick, storage, spoken };
}

describe("Coach log", () => {
  it("logs a cue played from a clip with time, line, tone and source", () => {
    const c = setup({ clip: true, playOk: true });
    const cue = c.tick();
    const [entry] = readCoachLog("ride-1", c.storage);
    expect(entry).toMatchObject({
      text: cue?.text,
      tone: "aggressive",
      voice: "clip",
      clip: "played",
    });
    expect(entry?.seconds).toBeGreaterThan(0);
  });
  it("logs a cue spoken by built-in speech as a missing clip", () => {
    const c = setup({ clip: false, playOk: true });
    c.tick();
    expect(readCoachLog("ride-1", c.storage)).toMatchObject([
      { voice: "built-in", clip: "missing" },
    ]);
  });
  it("logs a clip that failed to play, covered by built-in speech", () => {
    const c = setup({ clip: true, playOk: false });
    c.tick();
    expect(c.spoken).toHaveLength(1);
    expect(readCoachLog("ride-1", c.storage)).toMatchObject([
      { voice: "built-in", clip: "failed" },
    ]);
  });
  it("keeps nothing for a Ride with the Coach off", () => {
    const c = setup({ clip: true, playOk: true });
    c.tick(false);
    expect(readCoachLog("ride-1", c.storage)).toEqual([]);
  });
  it("keeps recent Rides only and clears with the Ride", () => {
    const s = memoryStorage();
    const entry = {
      seconds: 1,
      text: "a",
      tone: null,
      kind: "praise",
      voice: "clip",
      clip: "played",
    } as const;
    for (let i = 0; i < COACH_LOG_RIDES + 2; i++)
      writeCoachLog(`r${i}`, [entry], s);
    expect(readCoachLog("r0", s)).toEqual([]);
    expect(readCoachLog("r11", s)).toHaveLength(1);
    clearCoachLog("r11", s);
    expect(readCoachLog("r11", s)).toEqual([]);
  });
  it("holds only the Coach's own lines and times", () => {
    const c = setup({ clip: true, playOk: true });
    c.tick();
    const [entry] = readCoachLog("ride-1", c.storage);
    expect(Object.keys(entry ?? {}).sort()).toEqual(
      ["clip", "kind", "seconds", "text", "tone", "voice"].sort(),
    );
  });
});
