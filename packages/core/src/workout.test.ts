// biome-ignore-all lint/style/noNonNullAssertion: indexed access and lookups are known present here; checked by tests, rewriting is a separate cleanup
// Behaviour tests for the Workout notation and the planned timeline, lifted from
// the prototype (prototypes/calc.test.js) and extended for the rules in issue #3.
import { describe, expect, it } from "vitest";
import { calculate, type Plan, parseWorkout, planWorkout } from "./index.js";

const plan = (text: string, ftp: number | null = 250): Plan => {
  const parsed = parseWorkout(text);
  if (!parsed.ok)
    throw new Error(
      `expected a valid Workout: ${JSON.stringify(parsed.errors)}`,
    );
  return planWorkout(parsed.workout, ftp);
};

const errorLines = (text: string): number[] => {
  const parsed = parseWorkout(text);
  return parsed.ok ? [] : parsed.errors.map((e) => e.line);
};

const watts = (text: string, ftp = 250): number[] => {
  const p = plan(text, ftp);
  if (!p.watts) throw new Error("expected a watts series");
  return [...p.watts];
};

const loadOf = (text: string, ftp = 250): number =>
  calculate(watts(text, ftp), ftp)!.load;

describe("steps", () => {
  it("a steady percent Step resolves against FTP", () => {
    expect(watts("-10s 80%")).toEqual(Array.from({ length: 10 }, () => 200));
  });

  it("absolute watts and percent resolve to the same series", () => {
    expect(watts("-5m 250w")).toEqual(watts("-5m 100%"));
  });

  it("accepts an optional space after the dash", () => {
    expect(watts("- 10m 58%")).toEqual(watts("-10m 58%"));
  });

  it("accepts h, m, s and combined durations", () => {
    expect(plan("-1m30s 100%").durationSeconds).toBe(90);
    expect(plan("-1h 50%").durationSeconds).toBe(3600);
    expect(plan("-1h2m3s 50%").durationSeconds).toBe(3723);
    expect(plan("-45s 50%").durationSeconds).toBe(45);
  });

  it("a ramp is sampled at mid-second between its ends, in percent or watts", () => {
    expect(watts("-4s ramp 100-200w")).toEqual([112.5, 137.5, 162.5, 187.5]);
    expect(watts("-4s ramp 40-80%")).toEqual([112.5, 137.5, 162.5, 187.5]);
  });

  it("a ramp may go down", () => {
    expect(watts("-2s ramp 200-100w")).toEqual([175, 125]);
  });

  it("1 h at 100% from notation is Load 100", () => {
    expect(loadOf("-60m 100%")).toBeCloseTo(100, 9);
  });

  it("ramp 50-100% of FTP 250 for 10 min is 112.5 kJ", () => {
    expect(calculate(watts("-10m ramp 50-100%"), 250)!.workKj).toBeCloseTo(
      112.5,
      6,
    );
  });
});

describe("labels", () => {
  it("a label names the Steps beneath it until the next label", () => {
    const p = plan("Warmup\n-1m 50%\n-1m 60%\nMain\n-1m 100%\n-1m 30%");
    expect(p.steps.map((s) => s.label)).toEqual([
      "Warmup",
      "Warmup",
      "Main",
      "Main",
    ]);
  });

  it("Steps before any label have no label", () => {
    expect(plan("-1m 50%").steps[0]!.label).toBe("");
  });

  it('"5x8 threshold" is a plain label, not a repeat', () => {
    const p = plan("5x8 threshold\n-8m 98%");
    expect(p.steps).toHaveLength(1);
    expect(p.steps[0]!.label).toBe("5x8 threshold");
  });
});

describe("repeats", () => {
  it("a repeat block gives the same series as the hand-unrolled Workout", () => {
    const repeated = "Sets 3x\n-1m 120%\n-1m 50%";
    const unrolled = "-1m 120%\n-1m 50%\n-1m 120%\n-1m 50%\n-1m 120%\n-1m 50%";
    expect(watts(repeated)).toEqual(watts(unrolled));
    expect(loadOf(repeated)).toBeCloseTo(loadOf(unrolled), 9);
  });

  it('"Sets 10x" labels the repeated Steps "Sets"', () => {
    const p = plan("Sets 10x\n-20s 150%\n-40s 40%");
    expect(p.steps).toHaveLength(20);
    expect(new Set(p.steps.map((s) => s.label))).toEqual(new Set(["Sets"]));
  });

  it('"Sets" followed by a separate "10x" keeps the label "Sets"', () => {
    const p = plan("Sets\n10x\n-20s 150%");
    expect(p.steps).toHaveLength(10);
    expect(p.steps[0]!.label).toBe("Sets");
  });

  it("numbers each repetition", () => {
    const p = plan("2x\n-1m 100%\n-1m 50%");
    expect(p.steps.map((s) => s.repetition)).toEqual([
      { index: 1, count: 2 },
      { index: 1, count: 2 },
      { index: 2, count: 2 },
      { index: 2, count: 2 },
    ]);
  });

  it("a blank line ends a repeat block", () => {
    expect(
      plan("2x\n-1m 100%\n\n-1m 50%").steps.map((s) => s.durationSeconds),
    ).toEqual([60, 60, 60]);
    expect(plan("2x\n-1m 100%\n\n-1m 50%").steps[2]!.repetition).toBeNull();
  });

  it("the next label ends a repeat block", () => {
    expect(plan("2x\n-1m 100%\nEasy\n-1m 50%").steps).toHaveLength(3);
  });

  it("a second repeat token starts a new block rather than nesting", () => {
    expect(plan("2x\n-1m 50%\n3x\n-1m 60%").steps.map((s) => s.line)).toEqual([
      2, 2, 4, 4, 4,
    ]);
  });

  it("the end of the text ends a repeat block", () => {
    expect(plan("Sets 2x\n-1m 100%").steps).toHaveLength(2);
  });

  it("1x is a single pass", () => {
    expect(plan("1x\n-1m 100%").steps).toHaveLength(1);
  });

  it("the prototype's pasted example parses to the expected length", () => {
    const text =
      "Warmup\n-10m ramp 30-80%\n\n-5m 58%\n\nSets\n10x\n-20s 150%\n-40s 40%\n\n\n-10m 58%\n\n10x\n-20s 150%\n-40s 40%\n\n-10m 58%\n\n10x\n-20s 150%\n-40s 40%\n\n-3m 55%\n-10m ramp 75-30%";
    expect(plan(text).durationSeconds).toBe(
      (10 + 5 + 10 + 10 + 10 + 10 + 10 + 3 + 10) * 60,
    );
  });
});

describe("the planned timeline", () => {
  it("maps each second to its Step and each Step to its start", () => {
    const p = plan("-2s 50%\n-3s 100%");
    expect(p.stepAt).toEqual([0, 0, 1, 1, 1]);
    expect(p.steps.map((s) => s.startSeconds)).toEqual([0, 2]);
  });

  it("gives percent of FTP for every second", () => {
    expect(plan("-2s ramp 40-80%").percent).toEqual([50, 70]);
    expect(plan("-1s 300w", 250).percent).toEqual([120]);
  });

  it("without an FTP, percent Steps still give percentages but there are no watts", () => {
    const p = plan("-2s 80%", null);
    expect(p.watts).toBeNull();
    expect(p.percent).toEqual([80, 80]);
  });

  it("without an FTP, an absolute-watts Step has no percentage", () => {
    const p = plan("-1s 80%\n-1s 200w", null);
    expect(p.percent).toBeNull();
    expect(p.watts).toBeNull();
  });
});

describe("limits of the notation, explained plainly", () => {
  const messages = (text: string) => {
    const parsed = parseWorkout(text);
    return parsed.ok ? [] : parsed.errors.map((e) => `${e.line}: ${e.message}`);
  };

  it("explains a repeat inside a repeat", () => {
    const all = messages("Sets 3x\nInner 2x\n-1m 100%");
    expect(all[0]).toMatch(/^2: .*cannot be nested/);
    expect(all).toHaveLength(1);
  });

  it("explains a cadence target", () => {
    expect(messages("-5m 90rpm")[0]).toMatch(/^1: .*[Cc]adence.*not supported/);
    expect(messages("-5m 90 rpm")[0]).toMatch(/[Cc]adence/);
  });

  it("explains a heart rate target", () => {
    expect(messages("-5m 140bpm")[0]).toMatch(
      /^1: .*[Hh]eart rate.*not supported/,
    );
  });

  it("explains a power range written without ramp", () => {
    expect(messages("-5m 50-80%")[0]).toMatch(/ramp 50-80%/);
  });
});

describe("errors", () => {
  it("empty text is an error", () => {
    expect(errorLines("")).toEqual([1]);
    expect(errorLines("Warmup\n\n")).toEqual([1]);
  });

  it("reports a bad duration with its line", () => {
    const parsed = parseWorkout("Warmup\n-3 min 100%");
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors[0]!.line).toBe(2);
    expect(parsed.errors[0]!.message).toMatch(/duration/);
  });

  it("reports a bad target such as a letter O", () => {
    expect(errorLines("-5m 6O%")).toEqual([1]);
  });

  it("reports a malformed ramp", () => {
    expect(errorLines("-5m ramp 50%")).toEqual([1]);
  });

  it("reports a Step with no target", () => {
    expect(errorLines("-5m")).toEqual([1]);
  });

  it("reports a zero duration", () => {
    expect(errorLines("-0s 50%")).toEqual([1]);
  });

  it("reports a repeat count of zero", () => {
    expect(errorLines("0x\n-1m 50%")).toEqual([1]);
  });

  it("refuses a repeat with no Steps", () => {
    expect(errorLines("Sets 3x\n\n-1m 50%")).toEqual([1]);
  });

  it("reports every bad line, not just the first", () => {
    expect(errorLines("-5m 6O%\n-1m 50%\n-3 min 100%")).toEqual([1, 3]);
  });
});
