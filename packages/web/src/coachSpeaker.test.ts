import {
  memoryRideFile,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "@turbo/core";
import { describe, expect, it } from "vitest";
import { clipVoice } from "./coachClips.js";
import type { CoachLogEntry } from "./coachLog.js";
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
    expect(c.spoken).toEqual([{ text: expect.any(String), volume: 0.5 }]);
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
      style: "encouraging",
    });
  });
  it("falls back when the saved value is unreadable", () => {
    expect(readCoach(store("{nope"))).toEqual({
      on: false,
      volume: 1,
      style: "encouraging",
    });
    expect(readCoach(store('{"on":"yes","volume":7}'))).toEqual({
      on: false,
      volume: 1,
      style: "encouraging",
    });
  });
  it("survives a reload", () => {
    const data = new Map<string, string>();
    const s = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    saveCoach({ on: true, volume: 0.4, style: "encouraging" }, s);
    expect(data.has(COACH_STORAGE_KEY)).toBe(true);
    expect(readCoach(s)).toEqual({
      on: true,
      volume: 0.4,
      style: "encouraging",
    });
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

describe("Coach speaker: what the Rider hears for each signal", () => {
  const heard = (options: {
    cadence: number;
    bpm: number | null;
    power: number;
  }) => {
    const turbo = simulatedTurbo({ cadence: options.cadence });
    const strap =
      options.bpm === null ? null : simulatedHeartRateStrap(options.bpm);
    let now = 1_700_000_000_000;
    const result = Ride.start({
      name: "W",
      text: "Warmup\n-2m 50%\n\nMain\n-8m 100%",
      ftp: 200,
      turbo,
      heartRateStrap: strap,
      clock: { now: () => now },
      file: memoryRideFile(),
    });
    if (!result.ok) throw new Error(result.message);
    turbo.setPedalling(true);
    const kinds: string[] = [];
    const texts: string[] = [];
    let done: (ok: boolean) => void = () => undefined;
    const speaker = createCoachSpeaker(
      {
        speak: (text, _v, onDone) => {
          texts.push(text);
          done = onDone;
        },
        cancel: () => undefined,
      },
      { duckMusic: () => undefined },
    );
    for (let i = 0; i < 300; i++) {
      turbo.setPower(i < 120 ? 100 : options.power);
      now += 1000;
      result.ride.tick();
      const cue = speaker.tick({
        on: true,
        volume: 1,
        state: result.ride.state,
        over: false,
        thresholdHeartRate: options.bpm === null ? null : 160,
        coachStyle: "aggressive",
      });
      if (cue) kinds.push(cue.kind);
      done(true);
    }
    return { kinds, texts };
  };

  it("speaks about low cadence, heart rate zone and power below target", () => {
    const { kinds, texts } = heard({ cadence: 65, bpm: 165, power: 120 });
    expect(kinds).toContain("cadenceLow");
    expect(kinds.some((k) => k.startsWith("heart"))).toBe(true);
    expect(
      kinds.some((k) => k === "powerBelow" || k === "togetherFading"),
    ).toBe(true);
    for (const text of texts)
      expect(text).not.toMatch(/\d{2,3}\s*(rpm|bpm|watts)/);
  });
  it("says nothing about cadence or heart rate the Rider does not have", () => {
    const { kinds } = heard({ cadence: 0, bpm: null, power: 200 });
    expect(
      kinds.filter((k) => /^(cadence|heart|together|locked)/.test(k)),
    ).toEqual([]);
  });
});

describe("Coach speaker: instructor pace and no repeats", () => {
  function longRide() {
    const turbo = simulatedTurbo({ cadence: 65 });
    let now = 1_700_000_000_000;
    const result = Ride.start({
      name: "W",
      text: "Warmup\n-2m 50%\n\nMain\n-20m 100%\n\nRecover\n-2m 50%",
      ftp: 200,
      turbo,
      heartRateStrap: simulatedHeartRateStrap(150),
      clock: { now: () => now },
      file: memoryRideFile(),
    });
    if (!result.ok) throw new Error(result.message);
    turbo.setPedalling(true);
    turbo.setPower(100);
    const spoken: { text: string; at: number }[] = [];
    const logged: CoachLogEntry[] = [];
    let done: (ok: boolean) => void = () => undefined;
    const speaker = createCoachSpeaker(
      {
        speak: (text, _v, onDone) => {
          spoken.push({ text, at: result.ride.state.workoutSeconds });
          done = onDone;
        },
        cancel: () => undefined,
      },
      { duckMusic: () => undefined },
      () => undefined,
      { record: (e) => logged.push(e) },
    );
    const run = (n: number, power: number) => {
      turbo.setPower(power);
      for (let i = 0; i < n; i++) {
        now += 1000;
        result.ride.tick();
        speaker.tick({
          on: true,
          volume: 0.5,
          state: result.ride.state,
          over: false,
          thresholdHeartRate: 160,
        });
        done(true);
      }
    };
    return { run, spoken, logged };
  }
  it("speaks many cues in a long hard Step, none twice, with a heads-up first", () => {
    const c = longRide();
    c.run(110, 100);
    const headsUp = c.spoken.length;
    expect(headsUp).toBe(1);
    c.run(1000, 200);
    expect(c.spoken.length).toBeGreaterThan(7);
    const texts = c.spoken.map((s) => s.text);
    expect(new Set(texts).size).toBe(texts.length);
  });
  it("logs that it stayed silent once a situation has no unused line", () => {
    const c = longRide();
    c.run(120, 100);
    c.run(1100, 200);
    const silent = c.logged.filter((e) => e.silent);
    expect(silent.length).toBeGreaterThan(0);
    expect(silent[0]?.voice).toBe("none");
    expect(c.spoken.map((s) => s.text)).not.toContain("");
  });
});
