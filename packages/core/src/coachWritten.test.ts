import { describe, expect, it } from "vitest";
import {
  afterCue,
  type CoachCue,
  coachCue,
  memoryRideFile,
  newCoachHistory,
  Ride,
  simulatedTurbo,
} from "./index.js";

function session(text: string, power = 200) {
  const turbo = simulatedTurbo({ cadence: 90 });
  let now = 1_700_000_000_000;
  const result = Ride.start({
    name: "W",
    text,
    ftp: 200,
    turbo,
    heartRateStrap: null,
    clock: { now: () => now },
    file: memoryRideFile(),
  });
  if (!result.ok) throw new Error(result.message);
  turbo.setPedalling(true);
  turbo.setPower(power);
  let history = newCoachHistory();
  const spoken: { at: number; cue: CoachCue }[] = [];
  const run = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      now += 1000;
      result.ride.tick();
      const s = result.ride.state;
      const cue = coachCue(s, history, null, "encouraging");
      if (!cue) continue;
      history = afterCue(history, cue, s.workoutSeconds);
      if (!cue.silent) spoken.push({ at: s.workoutSeconds, cue });
    }
  };
  return { run, spoken, ride: result.ride };
}

const own = (s: ReturnType<typeof session>) =>
  s.spoken
    .filter((x) => x.cue.own)
    .map((x): [number, string] => [x.at, x.cue.text]);

describe("Coach cues written in the workout text", () => {
  it("says own words at the start of the Step, once", () => {
    const s = session('-5m 100%\n> start "Settle in"');
    s.run(60);
    const first = s.spoken.find((x) => x.cue.text === "Settle in");
    expect(first?.cue.own).toBe(true);
    expect(own(s)).toHaveLength(1);
    expect(first?.at).toBeLessThanOrEqual(3);
  });

  it("says a cue at the halfway point", () => {
    const s = session('-4m 100%\n> halfway "Halfway"');
    s.run(200);
    expect(own(s)).toEqual([[120, "Halfway"]]);
  });

  it("says a cue a number of seconds after the Step starts", () => {
    const s = session('-4m 100%\n> after 45s "Rhythm"');
    s.run(100);
    expect(own(s)).toEqual([[45, "Rhythm"]]);
  });

  it("says a cue a number of seconds before the Step ends", () => {
    const s = session('-4m 100%\n> before 20s "Nearly"');
    s.run(240);
    expect(own(s)).toEqual([[220, "Nearly"]]);
  });

  it("says a cue every N seconds, never the same words twice in a row", () => {
    const s = session('-5m 100%\n> every 1m "Smooth"\n> every 1m "Easy"');
    s.run(300);
    const words = own(s).map((x) => x[1]);
    expect(words.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < words.length; i++)
      expect(words[i]).not.toBe(words[i - 1]);
  });

  it("says a stock line as a stock line, not as own words", () => {
    const s = session("-4m 100%\n> halfway lastMinute");
    s.run(200);
    const hit = s.spoken.find((x) => x.at === 120);
    expect(hit?.cue.own).toBeUndefined();
    expect(hit?.cue.kind).toBe("lastMinute");
  });

  it("plays a written cue despite the minimum gap after an automatic cue", () => {
    const s = session('-4m 100%\n> after 12s "Now"');
    s.run(60);
    expect(own(s)).toEqual([[12, "Now"]]);
  });

  it("does not let the automatic Coach speak over a written cue", () => {
    const s = session('-6m 100%\n> every 25s "Mine"\n> talk chatty');
    s.run(300);
    const times = s.spoken.map((x) => x.at);
    for (const t of own(s).map((x) => x[0])) {
      expect(times.filter((x) => x === t)).toHaveLength(1);
      const before = s.spoken.filter(
        (x) => !x.cue.own && x.at < t && t - x.at <= 3,
      );
      expect(before).toEqual([]);
    }
  });

  it("follows a skipped Step and cues from the Step it lands in", () => {
    const s = session('-2m 100%\n> start "First"\n-2m 100%\n> start "Second"');
    s.run(5);
    s.ride.skip();
    s.run(10);
    expect(own(s).map((x) => x[1])).toContain("Second");
  });
});

describe("talkativeness", () => {
  const thirdCueAt = (text: string) => {
    const s = session(text);
    s.run(600);
    return s.spoken[2]?.at ?? Number.POSITIVE_INFINITY;
  };
  it("changes how often the automatic Coach speaks", () => {
    const quiet = thirdCueAt("> talk quiet\n-10m 100%");
    const normal = thirdCueAt("> talk normal\n-10m 100%");
    const chatty = thirdCueAt("> talk chatty\n-10m 100%");
    expect(quiet).toBeGreaterThan(normal);
    expect(normal).toBeGreaterThan(chatty);
  });
  it("lets a Step override the workout's level", () => {
    expect(thirdCueAt("> talk quiet\n-10m 100%\n> talk chatty")).toBe(
      thirdCueAt("> talk chatty\n-10m 100%"),
    );
  });
  it("leaves a workout with no Coach syntax riding as it does today", () => {
    expect(thirdCueAt("-10m 100%")).toBe(
      thirdCueAt("> talk normal\n-10m 100%"),
    );
  });
});
