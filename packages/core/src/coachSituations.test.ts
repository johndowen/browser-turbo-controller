import { describe, expect, it } from "vitest";
import {
  afterCue,
  COACH_LINES,
  COACH_PHRASES,
  COACH_STYLES,
  COACH_TUNING,
  type CoachCue,
  type CoachLineKind,
  type CoachStyle,
  coachCue,
  coachStyleFrom,
  memoryRideFile,
  newCoachHistory,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

const ONE = `Warmup\n-2m 50%\n\nMain\n-3m 100%\n\nRecover\n-2m 50%`;
const SETS = `Warmup\n-2m 50%\n\nSets 4x\n-2m 100%\n-1m 50%`;

interface Options {
  readonly workout?: string;
  readonly cadence?: number;
  readonly bpm?: number | null;
  readonly style?: CoachStyle;
}

function session(options: Options = {}) {
  const turbo = simulatedTurbo({ cadence: options.cadence ?? 90 });
  const strap =
    options.bpm == null ? null : simulatedHeartRateStrap(options.bpm);
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "W",
    text: options.workout ?? ONE,
    ftp: 200,
    turbo,
    heartRateStrap: strap,
    clock: { now: () => now },
    file: memoryRideFile(),
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  turbo.setPower(100);
  let history = newCoachHistory();
  const spoken: { at: number; cue: CoachCue }[] = [];
  const silent: { at: number; cue: CoachCue }[] = [];
  const run = (seconds: number, power?: number) => {
    if (power !== undefined) turbo.setPower(power);
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      result.ride.tick();
      const cue = coachCue(
        result.ride.state,
        history,
        options.bpm == null ? null : 160,
        options.style ?? "encouraging",
      );
      if (cue) {
        history = afterCue(history, cue, result.ride.state.workoutSeconds);
        const at = result.ride.state.workoutSeconds;
        if (cue.silent) silent.push({ at, cue });
        else spoken.push({ at, cue });
      }
    }
  };
  return { run, spoken, silent, ride: result.ride, strap };
}

const kinds = (s: { spoken: { cue: CoachCue }[] }) =>
  s.spoken.map((x) => x.cue.kind);
const hasKind = (s: { spoken: { cue: CoachCue }[] }, kind: CoachLineKind) =>
  kinds(s).includes(kind);

const ALL_TEXTS = new Set([
  ...COACH_PHRASES.encouraging,
  ...COACH_PHRASES.aggressive,
]);

describe("Coach phrase bank", () => {
  it("has exactly two tones, Encouraging and Aggressive, and no Calm", () => {
    expect(COACH_STYLES.map((s) => s.label)).toEqual([
      "Encouraging",
      "Aggressive",
    ]);
  });
  it("is fixed text with no live number placeholder or old-style line", () => {
    for (const text of ALL_TEXTS) {
      expect(text).not.toMatch(/\{|\d{3}\s*(watts|bpm)/);
    }
    expect(ALL_TEXTS.has("Nice and smooth. Find your rhythm.")).toBe(false);
    expect(ALL_TEXTS.has("Pedal, soldier. Get moving.")).toBe(false);
  });
  it("holds the approved lines", () => {
    expect(ALL_TEXTS).toContain("Cadence under 70! Spin those legs up, now!");
    expect(ALL_TEXTS).toContain("Harden up!");
    expect(COACH_LINES.lastMinute.encouraging).toHaveLength(5);
  });
  it("maps a remembered old style to a tone and unknown values to the default", () => {
    expect(coachStyleFrom("calm")).toBe("encouraging");
    expect(coachStyleFrom("driving")).toBe("aggressive");
    expect(coachStyleFrom("drill-sergeant")).toBe("aggressive");
    expect(coachStyleFrom("x")).toBe("encouraging");
    expect(coachStyleFrom(undefined)).toBe("encouraging");
    expect(coachStyleFrom("aggressive")).toBe("aggressive");
  });
});

describe("Coach cadence cues", () => {
  it("says a low-cadence line under 70 rpm", () => {
    const s = session({ cadence: 65 });
    s.run(120, 100);
    s.run(100, 200);
    expect(hasKind(s, "cadenceLow")).toBe(true);
    expect(hasKind(s, "cadenceVeryLow")).toBe(false);
  });
  it("says a stronger line under 60 rpm", () => {
    const s = session({ cadence: 55 });
    s.run(120, 100);
    s.run(100, 200);
    expect(hasKind(s, "cadenceVeryLow")).toBe(true);
  });
  it("says an over-spinning line above 110 rpm", () => {
    const s = session({ cadence: 120 });
    s.run(120, 100);
    s.run(100, 200);
    expect(hasKind(s, "cadenceHigh")).toBe(true);
  });
  it("says nothing about cadence in the good band, or without a reading", () => {
    const good = session({ cadence: 90 });
    good.run(120, 100);
    good.run(100, 200);
    const none = session({ cadence: 0 });
    none.run(120, 100);
    none.run(100, 200);
    for (const s of [good, none])
      expect(kinds(s).filter((k) => k.startsWith("cadence"))).toEqual([]);
  });
});

describe("Coach heart-rate cues", () => {
  it("uses the Rider's threshold, never a fixed bpm", () => {
    const at = (bpm: number) => {
      const s = session({ bpm });
      s.run(120, 100);
      s.run(100, 200);
      return kinds(s).find((k) => k.startsWith("heart"));
    };
    expect(at(147)).toBe("heartZoneFour");
    expect(at(155)).toBe("heartZoneFive");
    expect(at(161)).toBe("heartAtThreshold");
    expect(at(170)).toBe("heartOverThreshold");
  });
  it("says drift when heart rate rises across an interval", () => {
    const s = session({ bpm: 120 });
    s.run(120, 100);
    s.run(30, 200);
    s.strap?.setHeartRate(135);
    s.run(50, 200);
    expect(hasKind(s, "heartDrift")).toBe(true);
  });
  it("says nothing about heart rate without a strap", () => {
    const s = session();
    s.run(120, 100);
    s.run(180, 200);
    expect(kinds(s).filter((k) => k.startsWith("heart"))).toEqual([]);
    expect(kinds(s).filter((k) => k.startsWith("together"))).toEqual([]);
    expect(hasKind(s, "lockedIn")).toBe(false);
  });
});

describe("Coach power cues", () => {
  it("says a below-target line when under target", () => {
    const s = session();
    s.run(120, 100);
    s.run(100, 120);
    expect(hasKind(s, "powerBelow")).toBe(true);
  });
  it("names the zone of the Step when on target", () => {
    const s = session();
    s.run(120, 100);
    s.run(100, 200);
    expect(hasKind(s, "zoneThreshold")).toBe(true);
    expect(hasKind(s, "onTarget")).toBe(true);
  });
  it("uses the combined lines only with cadence, heart rate and power", () => {
    const all = session({ bpm: 150 });
    all.run(120, 100);
    all.run(100, 200);
    expect(kinds(all).some((k) => k === "together" || k === "lockedIn")).toBe(
      true,
    );
    const noCadence = session({ bpm: 150, cadence: 0 });
    noCadence.run(120, 100);
    noCadence.run(100, 200);
    expect(
      kinds(noCadence).some((k) => k === "together" || k === "lockedIn"),
    ).toBe(false);
  });
});

describe("Coach countdown and heads-up", () => {
  it("speaks at 60, 30, 10 and the last five seconds of a hard Step, then releases", () => {
    const s = session();
    s.run(120 + 180 + 3, 200);
    const marks = s.spoken
      .filter((x) => x.cue.key.startsWith("countdown"))
      .map((x) => x.cue.key.split(":")[2]);
    expect(marks).toEqual(["60", "30", "10", "5"]);
    expect(hasKind(s, "release")).toBe(true);
  });
  it("says a heads-up shortly before an interval and none before an easy Step", () => {
    const s = session();
    s.run(116, 100);
    expect(s.spoken.some((x) => x.cue.kind === "heads-up")).toBe(true);
    s.run(300, 200);
    expect(s.spoken.filter((x) => x.cue.kind === "heads-up").length).toBe(1);
  });
});

describe("Coach session position", () => {
  it("announces the start, the second half, the last interval and a weaker one", () => {
    const s = session({ workout: SETS });
    s.run(120, 100);
    s.run(120, 200);
    s.run(60, 100);
    s.run(120, 140);
    s.run(60, 100);
    s.run(120, 200);
    s.run(60, 100);
    s.run(120, 200);
    expect(hasKind(s, "sessionStart")).toBe(true);
    expect(hasKind(s, "sessionSecondHalf")).toBe(true);
    expect(hasKind(s, "sessionWeaker")).toBe(true);
    expect(hasKind(s, "sessionHalfway")).toBe(true);
    expect(hasKind(s, "sessionLast")).toBe(true);
  });
});

const LONG = `Warmup\n-2m 50%\n\nMain\n-20m 100%\n\nRecover\n-2m 50%`;

describe("Coach instructor pace and no repeats", () => {
  it("speaks a cue about every 15 to 20 seconds in a long hard Step", () => {
    const s = session({ workout: LONG, cadence: 65, bpm: 150 });
    s.run(120, 100);
    s.run(120, 200);
    const inStep = s.spoken.filter((x) => x.at > 120);
    expect(inStep.length).toBeGreaterThanOrEqual(6);
  });
  it("never says a line twice in a Ride while an unused one exists", () => {
    const s = session({ workout: LONG, cadence: 65, bpm: 150 });
    s.run(120, 100);
    s.run(1100, 200);
    const texts = s.spoken.map((x) => x.cue.text);
    expect(new Set(texts).size).toBe(texts.length);
  });
  it("stays silent and says so when a situation has no unused line left", () => {
    const s = session({ workout: LONG, cadence: 65, bpm: 150 });
    s.run(120, 100);
    s.run(1100, 200);
    expect(s.silent.length).toBeGreaterThan(0);
    expect(s.silent.every((x) => x.cue.text === "")).toBe(true);
  });
  it("looks ahead before a hard Step starts, earlier than ten seconds", () => {
    const s = session({ workout: LONG, cadence: 90 });
    s.run(110, 100);
    const ahead = s.spoken.find((x) => x.cue.kind === "heads-up");
    expect(ahead).toBeDefined();
    expect(ahead?.at).toBeLessThan(120);
    expect(ahead?.at).toBeGreaterThanOrEqual(100);
  });
  it("keeps the gaps in the tuning values", () => {
    expect(COACH_TUNING.situationGapSeconds).toBeLessThanOrEqual(20);
  });
});

describe("Coach existing rules", () => {
  it("never repeats a line twice in a row and keeps the minimum gap", () => {
    const s = session({ workout: SETS, cadence: 65, bpm: 150 });
    s.run(120);
    s.run(600, 200);
    const texts = s.spoken.map((x) => x.cue.text);
    texts.forEach((t, i) => {
      if (i > 0) expect(t).not.toBe(texts[i - 1]);
    });
    s.spoken.forEach((x, i) => {
      const before = s.spoken[i - 1];
      if (
        before &&
        x.cue.kind !== "heads-up" &&
        !x.cue.key.startsWith("countdown")
      )
        expect(x.at - before.at).toBeGreaterThanOrEqual(4);
    });
  });
  it("is quiet during an easy Step", () => {
    const s = session();
    s.run(100, 100);
    expect(s.spoken.filter((x) => x.cue.kind !== "heads-up")).toEqual([]);
  });
  it("is silent when Paused", () => {
    const s = session({ cadence: 65 });
    s.run(120, 100);
    s.run(100, 200);
    s.ride.pause();
    const before = s.spoken.length;
    s.run(100, 200);
    expect(s.spoken.length).toBe(before);
  });
  it("speaks the other tone's lines when asked", () => {
    const e = session({ cadence: 65, style: "encouraging" });
    e.run(120, 100);
    e.run(100, 200);
    const a = session({ cadence: 65, style: "aggressive" });
    a.run(120, 100);
    a.run(100, 200);
    const first = (x: typeof e) =>
      x.spoken.find((c) => c.cue.kind === "cadenceLow")?.cue.text;
    expect(COACH_LINES.cadenceLow.encouraging).toContain(first(e));
    expect(COACH_LINES.cadenceLow.aggressive).toContain(first(a));
  });
});
