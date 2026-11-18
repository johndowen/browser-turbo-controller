import { describe, expect, it } from "vitest";
import {
  afterCue,
  COACH_PHRASES,
  COACH_STYLES,
  COACH_TUNING,
  type CoachCue,
  type CoachStyle,
  coachCue,
  effortLevel,
  isCoachStyle,
  memoryRideFile,
  newCoachHistory,
  Ride,
  simulatedHeartRateStrap,
  simulatedTurbo,
} from "./index.js";

const WORKOUT = `Warmup\n-2m 50%\n\nMain\n-3m 100%\n\nRecover\n-2m 50%`;

function session(strapBpm: number | null = null) {
  let style: CoachStyle = "calm";
  const turbo = simulatedTurbo();
  const strap = strapBpm === null ? null : simulatedHeartRateStrap(strapBpm);
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "W",
    text: WORKOUT,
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
  const run = (seconds: number, power?: number) => {
    if (power !== undefined) turbo.setPower(power);
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      result.ride.tick();
      const cue = coachCue(
        result.ride.state,
        history,
        strapBpm ? 160 : null,
        style,
      );
      if (cue) {
        history = afterCue(history, cue, result.ride.state.workoutSeconds);
        spoken.push({ at: result.ride.state.workoutSeconds, cue });
      }
    }
  };
  return {
    ride: result.ride,
    run,
    spoken,
    strap,
    turbo,
    setStyle: (next: CoachStyle) => {
      style = next;
    },
  };
}

const nonHeadsUp = (s: { cue: CoachCue }[]) =>
  s.filter((x) => x.cue.kind !== "heads-up");

describe("Coach effort cues", () => {
  it("says nothing beyond the heads-up at the start of a Step", () => {
    const s = session();
    s.run(110);
    s.run(15, 400);
    expect(nonHeadsUp(s.spoken)).toEqual([]);
  });

  it("speaks more often and more fiercely as power rises against the target", () => {
    const calm = session();
    calm.run(120);
    calm.run(150, 150);
    const hard = session();
    hard.run(120);
    hard.run(150, 260);
    const kinds = (x: ReturnType<typeof session>) =>
      nonHeadsUp(x.spoken).filter((c) => c.cue.kind !== "countdown");
    expect(kinds(hard).length).toBeGreaterThan(kinds(calm).length);
    expect(kinds(calm).map((c) => c.cue.kind)).toContain("settle");
    expect(kinds(hard).map((c) => c.cue.kind)).toContain("fierce");
  });

  it("moves from settle to push to fierce as effort rises", () => {
    const kind = (power: number) => {
      const s = session();
      s.run(120);
      s.run(60, power);
      return nonHeadsUp(s.spoken).at(0)?.cue.kind;
    };
    expect(kind(150)).toBe("settle");
    expect(kind(200)).toBe("push");
    expect(kind(260)).toBe("fierce");
  });

  it("combines heart rate with power and works from power alone with no strap", () => {
    const noStrap = session();
    noStrap.run(150, 150);
    expect(effortLevel(noStrap.ride.state, null)).toBe(1);
    const strap = session(170);
    strap.run(150, 150);
    expect(effortLevel(strap.ride.state, 160)).toBe(4);
  });

  it("one noisy power reading does not change the tone", () => {
    const s = session();
    s.run(150, 150);
    const before = effortLevel(s.ride.state, null);
    s.run(1, 600);
    expect(effortLevel(s.ride.state, null)).toBe(before);
  });

  it("counts down the last 30 seconds of a hard Step and releases at its end", () => {
    const s = session();
    s.run(120 + 180 + 3, 200);
    const text = s.spoken.map((c) => c.cue);
    const counts = text.filter((c) => c.kind === "countdown");
    expect(counts.map((c) => c.key.split(":")[2])).toEqual(["30", "20"]);
    expect(counts[0]?.text).toMatch(/30/);
    expect(text.some((c) => c.kind === "release")).toBe(true);
  });

  it("keeps easy Steps and recovery to a heads-up and an occasional praise", () => {
    const s = session();
    s.run(110, 150);
    const easy = s.spoken.filter((c) => c.cue.stepIndex === 0);
    expect(
      easy.every((c) => c.cue.kind === "heads-up" || c.cue.kind === "praise"),
    ).toBe(true);
    s.run(180 + 100, 100);
    const recovery = s.spoken.filter((c) => c.at > 300);
    expect(
      recovery.every((c) =>
        ["heads-up", "praise", "release"].includes(c.cue.kind),
      ),
    ).toBe(true);
  });

  it("never repeats a line back to back and keeps the minimum gap", () => {
    const s = session();
    s.run(120);
    s.run(180, 300);
    const lines = s.spoken.map((c) => c.cue.text);
    for (let i = 1; i < lines.length; i++)
      expect(lines[i]).not.toBe(lines[i - 1]);
    for (let i = 1; i < s.spoken.length; i++) {
      const a = s.spoken[i - 1];
      const b = s.spoken[i];
      if (a && b && b.cue.kind !== "heads-up" && b.cue.kind !== "release")
        expect(b.at - a.at).toBeGreaterThanOrEqual(
          COACH_TUNING.minimumGapSeconds,
        );
    }
  });

  it("keeps the effort thresholds and gaps as settings in one place", () => {
    expect(Object.keys(COACH_TUNING)).toEqual(
      expect.arrayContaining([
        "powerLevelFrom",
        "heartRateLevelFromPercent",
        "gapSecondsByLevel",
        "minimumGapSeconds",
        "countdownMarks",
      ]),
    );
    const s = session();
    s.run(120);
    const level = (ratio: number) => {
      s.run(15, 200 * ratio);
      return effortLevel(s.ride.state, null);
    };
    const [l1, , , l4] = COACH_TUNING.powerLevelFrom;
    expect(level(l1 + 0.02)).toBeGreaterThanOrEqual(1);
    expect(level(l4 + 0.1)).toBe(4);
  });

  it("is silent while Paused", () => {
    const s = session();
    s.run(150, 300);
    s.ride.pause();
    expect(coachCue(s.ride.state, newCoachHistory(), null)).toBeNull();
  });
});

const allLines = (style: CoachStyle) =>
  Object.values(COACH_PHRASES[style]).flat();

const isLineOf = (style: CoachStyle, text: string) =>
  allLines(style).some((line) => {
    const [head = "", tail = ""] = line.split("{n}");
    return line.includes("{n}")
      ? text.startsWith(head) &&
          text.endsWith(tail) &&
          /^\d+$/.test(text.slice(head.length, text.length - tail.length))
      : text === line;
  });

describe("Coach styles", () => {
  it("recognises only the offered styles", () => {
    expect(isCoachStyle("driving")).toBe(true);
    expect(isCoachStyle("shouty")).toBe(false);
  });

  it("has lines for every cue kind in every style", () => {
    for (const { value } of COACH_STYLES)
      for (const lines of Object.values(COACH_PHRASES[value]))
        expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(COACH_STYLES.length).toBeGreaterThanOrEqual(2);
  });

  it("speaks no line from another style", () => {
    for (const { value } of COACH_STYLES) {
      const s = session();
      s.setStyle(value);
      s.run(130, 100);
      s.run(170, 260);
      const said = nonHeadsUp(s.spoken);
      expect(said.length).toBeGreaterThan(0);
      for (const { cue } of said) expect(isLineOf(value, cue.text)).toBe(true);
    }
  });

  it("changes style on the next cue", () => {
    const s = session();
    s.run(130, 100);
    s.run(40, 260);
    const before = nonHeadsUp(s.spoken).length;
    s.setStyle("drill-sergeant");
    s.run(60, 260);
    const after = nonHeadsUp(s.spoken).slice(before);
    expect(after.length).toBeGreaterThan(0);
    for (const { cue } of after)
      expect(isLineOf("drill-sergeant", cue.text)).toBe(true);
  });
});
