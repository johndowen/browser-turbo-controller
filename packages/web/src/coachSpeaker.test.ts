import { memoryRideFile, Ride, simulatedTurbo } from "@turbo/core";
import { describe, expect, it } from "vitest";
import { clipVoice } from "./coachClips.js";
import { COACH_STORAGE_KEY, readCoach, saveCoach } from "./coachSettings.js";
import { type CoachVoice, createCoachSpeaker } from "./coachSpeaker.js";

function setup() {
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
  const run = (n: number) => {
    for (let i = 0; i < n; i++) {
      now += 1000;
      result.ride.tick();
    }
  };
  run(1);
  const spoken: { text: string; volume: number }[] = [];
  const ducks: boolean[] = [];
  let done: (ok: boolean) => void = () => undefined;
  let cancelled = 0;
  const voice: CoachVoice = {
    speak: (text, volume, onDone) => {
      spoken.push({ text, volume });
      done = onDone;
    },
    cancel: () => {
      cancelled++;
    },
  };
  let blocked = 0;
  const speaker = createCoachSpeaker(
    voice,
    { duckMusic: (d) => ducks.push(d) },
    () => blocked++,
  );
  const tick = (over = false, on = true) =>
    speaker.tick({ on, volume: 0.5, state: result.ride.state, over });
  return {
    ride: result.ride,
    run,
    spoken,
    ducks,
    tick,
    finish: (ok = true) => done(ok),
    cancelled: () => cancelled,
    blocked: () => blocked,
  };
}

describe("Coach speaker", () => {
  it("speaks the heads-up at the chosen volume, once", () => {
    const c = setup();
    c.run(50);
    c.tick();
    c.finish();
    c.tick();
    expect(c.spoken).toEqual([
      { text: "Next: 30 seconds at 200 watts", volume: 0.5 },
    ]);
  });
  it("says nothing while off", () => {
    const c = setup();
    c.run(50);
    c.tick(false, false);
    expect(c.spoken).toEqual([]);
  });
  it("says nothing while Paused", () => {
    const c = setup();
    c.run(50);
    c.ride.pause();
    c.tick();
    expect(c.spoken).toEqual([]);
  });
  it("says nothing once discarded or finished", () => {
    const c = setup();
    c.run(50);
    c.tick(true);
    expect(c.spoken).toEqual([]);
  });
  it("lowers the music while speaking and restores it afterwards", () => {
    const c = setup();
    c.run(50);
    c.tick();
    expect(c.ducks).toEqual([true]);
    c.finish();
    expect(c.ducks).toEqual([true, false]);
  });
  it("cancels and restores the music when Paused mid-cue", () => {
    const c = setup();
    c.run(50);
    c.tick();
    c.ride.pause();
    c.tick();
    expect(c.cancelled()).toBe(1);
    expect(c.ducks).toEqual([true, false]);
  });
  it("reports when the browser will not allow speech", () => {
    const c = setup();
    c.run(50);
    c.tick();
    c.finish(false);
    expect(c.blocked()).toBe(1);
  });
});

describe("Coach settings", () => {
  const store = (value: string | null) => ({
    getItem: () => value,
    setItem: () => undefined,
  });
  it("is off at the default volume with nothing saved", () => {
    expect(readCoach(store(null))).toEqual({
      on: false,
      volume: 1,
      style: "calm",
    });
  });
  it("falls back when the saved value is unreadable", () => {
    expect(readCoach(store("{nope"))).toEqual({
      on: false,
      volume: 1,
      style: "calm",
    });
    expect(readCoach(store('{"on":"yes","volume":7}'))).toEqual({
      on: false,
      volume: 1,
      style: "calm",
    });
  });
  it("survives a reload", () => {
    const data = new Map<string, string>();
    const s = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    saveCoach({ on: true, volume: 0.4, style: "calm" }, s);
    expect(data.has(COACH_STORAGE_KEY)).toBe(true);
    expect(readCoach(s)).toEqual({ on: true, volume: 0.4, style: "calm" });
  });
});

describe("Coach speaker music with clips", () => {
  it("lowers the music while a clip plays and returns it afterwards", () => {
    const ducks: boolean[] = [];
    let end: (ok: boolean) => void = () => undefined;
    const played: Blob[] = [];
    const clip = new Blob(["x"], { type: "audio/mpeg" });
    const voice = clipVoice(
      { get: () => clip },
      {
        play: (b, _v, done) => {
          played.push(b);
          end = done;
          return { stop: () => undefined };
        },
      },
      null,
    );
    const speaker = createCoachSpeaker(voice, {
      duckMusic: (d) => ducks.push(d),
    });
    const turbo = simulatedTurbo();
    let now = 1_700_000_000_000;
    const r = Ride.start({
      name: "W",
      text: "Warmup\n-1m 50%\n\nSets 2x\n-30s 100%\n-30s 50%",
      ftp: 200,
      turbo,
      heartRateStrap: null,
      clock: { now: () => now },
      file: memoryRideFile(),
    });
    if (!r.ok) throw new Error(r.message);
    turbo.setPedalling(true);
    for (let i = 0; i < 51; i++) {
      now += 1000;
      r.ride.tick();
    }
    speaker.tick({ on: true, volume: 1, state: r.ride.state, over: false });
    expect(played).toEqual([clip]);
    expect(ducks).toEqual([true]);
    end(true);
    expect(ducks).toEqual([true, false]);
  });
});
